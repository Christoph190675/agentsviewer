// Cycle de vie des agents : lancement, conversation, statuts, persistance au fil de l'eau, diffusion.

import { randomUUID } from 'node:crypto';
import { existsSync, statSync } from 'node:fs';
import {
  MAX_ETAPES_PAR_TOUR_DEFAUT,
  TAILLE_MAX_RESULTAT,
  attendUtilisateur,
  estActif,
  transitionAutorisee,
  type Agent,
  type AgentResume,
  type CodeErreur,
  type ContenuElement,
  type DetailAgent,
  type Fournisseur,
  type LancementAgent,
  type ParametresLancement,
  type StatutAgent,
} from '@pilote/shared';
import type { Depots } from '../stockage/depots.js';
import type { FournisseurModeles } from '../fournisseurs/fournisseur.js';
import type {
  AppelOutil,
  DecisionImmediate,
  EvenementMoteur,
  MoteurAgent,
  PolitiqueOutils,
  ReponsePermission,
  SessionMoteur,
} from '../moteur/moteur-agent.js';
import { decider, messageRefus } from './decider.js';
import type { Diffuseur } from './diffuseur.js';
import { Ordonnanceur } from './ordonnanceur.js';

export class ErreurMetier extends Error {
  constructor(
    readonly code: CodeErreur,
    message: string,
    readonly statutHttp: number,
    readonly champs?: Record<string, string>,
  ) {
    super(message);
  }
}

export interface DependancesService {
  depots: Depots;
  diffuseur: Diffuseur;
  moteur: MoteurAgent;
  fournisseurs: Partial<Record<Fournisseur, FournisseurModeles>>;
  env?: NodeJS.ProcessEnv;
  maintenant?: () => Date;
  /** Nombre maximal d'agents locaux simultanément dans un tour (FR-033). Défaut 1. */
  maxAgentsLocaux?: number;
}

/** État en mémoire d'un agent actif (non persisté). */
interface EtatActif {
  session: SessionMoteur | null;
  etapesDuTour: number;
  limiteAtteinte: boolean;
  dernierCoutSession: number | null;
  termineDemande: boolean;
}

export function resumer(agent: Agent): AgentResume {
  return {
    id: agent.id,
    nomDefinition: agent.nomDefinition,
    debutTache: agent.tache.length > 120 ? `${agent.tache.slice(0, 119)}…` : agent.tache,
    statut: agent.statut,
    rangFile: agent.rangFile,
    modele: agent.parametres.modele,
    lanceLe: agent.lanceLe,
    finiLe: agent.finiLe,
    attendUtilisateur: attendUtilisateur(agent.statut),
  };
}

export class ServiceAgents {
  private readonly actifs = new Map<string, EtatActif>();
  private readonly maintenant: () => Date;
  private readonly ordonnanceur: Ordonnanceur;

  constructor(private readonly deps: DependancesService) {
    this.maintenant = deps.maintenant ?? (() => new Date());
    this.ordonnanceur = new Ordonnanceur(deps.maxAgentsLocaux ?? 1);
  }

  private horodatage(): string {
    return this.maintenant().toISOString();
  }

  // ---------------------------------------------------------------- Lectures

  lister(): AgentResume[] {
    return this.deps.depots.agents.lister().map((a) => resumer(this.avecRang(a)));
  }

  detail(id: string): DetailAgent {
    const agent = this.trouver(id);
    return {
      agent,
      elements: this.deps.depots.elements.lister(id),
      demandeEnAttente: this.deps.depots.demandes.enAttente(id),
    };
  }

  private trouver(id: string): Agent {
    const agent = this.deps.depots.agents.trouver(id);
    if (!agent) throw new ErreurMetier('introuvable', 'Agent introuvable.', 404);
    return this.avecRang(agent);
  }

  /** Le rang dans la file n'est pas persisté : il est lu dans l'ordonnanceur. */
  private avecRang(agent: Agent): Agent {
    agent.rangFile = this.ordonnanceur.rang(agent.id);
    return agent;
  }

  // ---------------------------------------------------------------- Lancement (US1)

  lancer(demande: LancementAgent): Agent {
    const tache = demande.tache?.trim() ?? '';
    if (tache === '') {
      throw new ErreurMetier('validation', 'La tâche est obligatoire.', 400, { tache: 'La tâche est obligatoire.' });
    }
    const definition = this.deps.depots.definitions.trouver(demande.definitionId);
    if (!definition) throw new ErreurMetier('introuvable', 'Définition introuvable.', 404);

    const a = demande.ajustements ?? {};
    const parametres: ParametresLancement = {
      promptSysteme: a.promptSysteme ?? definition.promptSysteme,
      outils: a.outils ?? definition.outils,
      dossierTravail: a.dossierTravail ?? definition.dossierTravail,
      modele: a.modele ?? definition.modele,
      maxEtapesParTour: a.maxEtapesParTour ?? definition.maxEtapesParTour ?? MAX_ETAPES_PAR_TOUR_DEFAUT,
    };

    if (!existsSync(parametres.dossierTravail) || !statSync(parametres.dossierTravail).isDirectory()) {
      throw new ErreurMetier(
        'dossier_introuvable',
        `Le dossier de travail « ${parametres.dossierTravail} » n'existe plus.`,
        422,
      );
    }
    const fournisseur = this.deps.fournisseurs[parametres.modele.fournisseur];
    if (!fournisseur) {
      throw new ErreurMetier(
        'fournisseur_indisponible',
        `Le fournisseur « ${parametres.modele.fournisseur} » n'est pas disponible.`,
        422,
      );
    }

    const maintenant = this.horodatage();
    const agent: Agent = {
      id: randomUUID(),
      definitionId: definition.id,
      nomDefinition: definition.nom,
      parametres,
      tache,
      statut: 'en_file',
      rangFile: null,
      outilsAutorisesPourLaSuite: [],
      lanceLe: maintenant,
      finiLe: null,
      debutTourLe: null,
      derniereActiviteLe: maintenant,
      nbTours: 0,
      nbEtapes: 0,
      coutUsd: parametres.modele.fournisseur === 'claude' ? 0 : null,
      messageErreur: null,
    };
    this.deps.depots.agents.enregistrer(agent);
    this.deps.diffuseur.diffuser({ type: 'agent_cree', agent: resumer(agent) });
    this.ajouterElement(agent.id, { type: 'message_utilisateur', texte: tache });

    const etat: EtatActif = {
      session: null,
      etapesDuTour: 0,
      limiteAtteinte: false,
      dernierCoutSession: null,
      termineDemande: false,
    };
    this.actifs.set(agent.id, etat);
    const demarrer = () => {
      const a = this.trouver(agent.id);
      if (a.statut !== 'en_file') return; // arrêté pendant l'attente
      a.rangFile = null;
      a.debutTourLe = this.horodatage();
      this.changerStatut(a, 'en_cours');
      etat.session = this.deps.moteur.demarrer({
        parametres,
        tache,
        env: fournisseur.environnement(this.deps.env ?? process.env),
        politique: this.politique(agent.id),
        surEvenement: (e) => this.surEvenement(agent.id, e),
      });
    };
    if (parametres.modele.fournisseur === 'ollama') {
      const rang = this.ordonnanceur.demander(agent.id, demarrer);
      if (rang !== null) this.deps.diffuseur.diffuser({ type: 'agent_mis_a_jour', agent: resumer(this.trouver(agent.id)) });
    } else {
      demarrer();
    }
    return this.trouver(agent.id);
  }

  // ---------------------------------------------------------------- File d'attente (US2)

  /** Rend la place d'un agent local (fin de tour, arrêt, erreur) et met à jour les rangs de la file. */
  private libererPlace(agentId: string): void {
    const avant = new Map(this.ordonnanceur.enFile().map((id) => [id, this.ordonnanceur.rang(id)]));
    this.ordonnanceur.liberer(agentId);
    for (const id of this.ordonnanceur.enFile()) {
      if (avant.get(id) !== this.ordonnanceur.rang(id)) {
        this.deps.diffuseur.diffuser({ type: 'agent_mis_a_jour', agent: resumer(this.trouver(id)) });
      }
    }
  }

  // ---------------------------------------------------------------- Politique d'outils

  private politique(agentId: string): PolitiqueOutils {
    return {
      decider: (appel: AppelOutil): DecisionImmediate => {
        const agent = this.trouver(agentId);
        const d = decider(appel, {
          outils: agent.parametres.outils,
          dossierTravail: agent.parametres.dossierTravail,
          outilsAutorisesPourLaSuite: agent.outilsAutorisesPourLaSuite,
        });
        if (d.type === 'refuser') {
          this.ajouterElement(agentId, {
            type: 'refus_automatique',
            toolUseId: appel.toolUseId,
            outil: appel.outil,
            raison: d.raison,
            ...(d.raison === 'hors_dossier' ? { chemin: d.chemin } : {}),
          });
          return { type: 'refuser', message: messageRefus(d) };
        }
        return d;
      },
      // La validation par l'utilisateur arrive avec US3 ; d'ici là, un outil soumis à validation est refusé.
      demander: async (): Promise<ReponsePermission> => ({
        autorise: false,
        message: "Cet outil demande une validation de l'utilisateur, qui n'est pas encore disponible.",
      }),
    };
  }

  // ---------------------------------------------------------------- Événements du moteur

  private surEvenement(agentId: string, e: EvenementMoteur): void {
    const etat = this.actifs.get(agentId);
    if (!etat) return;
    const agent = this.deps.depots.agents.trouver(agentId);
    if (!agent || !estActif(agent.statut)) return;

    switch (e.type) {
      case 'etape':
        etat.etapesDuTour += 1;
        agent.nbEtapes += 1;
        this.deps.depots.agents.enregistrer(agent);
        if (etat.etapesDuTour >= agent.parametres.maxEtapesParTour && !etat.limiteAtteinte) {
          etat.limiteAtteinte = true;
          void etat.session?.interrompreTour();
        }
        return;
      case 'message_agent':
        if (e.texte.trim() !== '') this.ajouterElement(agentId, { type: 'message_agent', texte: e.texte });
        return;
      case 'appel_outil':
        this.ajouterElement(agentId, {
          type: 'appel_outil',
          toolUseId: e.toolUseId,
          outil: e.outil,
          parametres: e.parametres,
        });
        return;
      case 'resultat_outil': {
        const tronque = e.texte.length > TAILLE_MAX_RESULTAT;
        this.ajouterElement(agentId, {
          type: 'resultat_outil',
          toolUseId: e.toolUseId,
          texte: tronque ? e.texte.slice(0, TAILLE_MAX_RESULTAT) : e.texte,
          estErreur: e.estErreur,
          tronque,
        });
        return;
      }
      case 'fin_tour':
        this.finDeTour(agent, etat, e.coutSessionUsd);
        return;
      case 'erreur':
        this.passerEnErreur(agent, e.message);
        return;
      case 'fin':
        this.actifs.delete(agentId);
        if (agent.statut === 'attente_reponse' && etat.termineDemande) {
          this.changerStatut(agent, 'termine');
          this.libererPlace(agentId);
        } else {
          this.passerEnErreur(agent, "L'agent s'est arrêté de façon inattendue.");
        }
        return;
    }
  }

  private finDeTour(agent: Agent, etat: EtatActif, coutSession: number | null): void {
    const fin = this.maintenant();
    const debut = agent.debutTourLe ? new Date(agent.debutTourLe).getTime() : fin.getTime();
    // Le coût rapporté par le SDK est supposé cumulé sur la session : on garde la part du tour.
    let coutTour: number | undefined;
    if (coutSession !== null) {
      coutTour = Math.max(0, coutSession - (etat.dernierCoutSession ?? 0));
      etat.dernierCoutSession = coutSession;
      agent.coutUsd = coutSession;
    }
    this.ajouterElement(agent.id, {
      type: 'fin_tour',
      nbEtapes: etat.etapesDuTour,
      dureeMs: fin.getTime() - debut,
      ...(coutTour !== undefined ? { coutUsd: coutTour } : {}),
      limiteAtteinte: etat.limiteAtteinte,
    });
    etat.etapesDuTour = 0;
    etat.limiteAtteinte = false;
    const a = this.trouver(agent.id);
    a.nbTours += 1;
    a.coutUsd = agent.coutUsd;
    a.debutTourLe = null;
    this.changerStatut(a, 'attente_reponse');
    this.libererPlace(agent.id);
  }

  private passerEnErreur(agent: Agent, message: string): void {
    const a = this.trouver(agent.id);
    if (!estActif(a.statut)) return;
    this.ajouterElement(a.id, { type: 'erreur', message });
    const apres = this.trouver(a.id);
    apres.messageErreur = message;
    this.changerStatut(apres, 'erreur');
    const etat = this.actifs.get(a.id);
    this.actifs.delete(a.id);
    void etat?.session?.arreter().catch(() => undefined);
    this.libererPlace(a.id);
  }

  // ---------------------------------------------------------------- Outils internes

  private changerStatut(agent: Agent, statut: StatutAgent): void {
    if (agent.statut !== statut && !transitionAutorisee(agent.statut, statut)) {
      throw new ErreurMetier(
        'transition_invalide',
        `Impossible de passer de « ${agent.statut} » à « ${statut} ».`,
        409,
      );
    }
    agent.statut = statut;
    if (!estActif(statut) && agent.finiLe === null) agent.finiLe = this.horodatage();
    this.deps.depots.agents.enregistrer(agent);
    this.deps.diffuseur.diffuser({ type: 'agent_mis_a_jour', agent: resumer(agent) });
  }

  private ajouterElement(agentId: string, contenu: ContenuElement): void {
    const le = this.horodatage();
    const element = this.deps.depots.elements.ajouter(agentId, contenu, le);
    const agent = this.deps.depots.agents.trouver(agentId);
    if (agent) {
      agent.derniereActiviteLe = le;
      this.deps.depots.agents.enregistrer(agent);
    }
    this.deps.diffuseur.diffuser({ type: 'element_ajoute', agentId, element });
  }
}
