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
  type ChoixDecision,
  type ContenuElement,
  type DecisionPermission,
  type DemandePermission,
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
import { validerAjustements } from '../definitions/validation.js';
import { masquerSecrets } from '../fournisseurs/secrets.js';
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
  /** Demande de permission en attente de décision (au plus une, US3). */
  attente: { demandeId: string; resoudre: (r: ReponsePermission) => void } | null;
  /** Outils appelés dont le résultat n'est pas encore revenu (toolUseId → nom), pour l'arrêt. */
  outilsEnCours: Map<string, string>;
}

const DECISIONS: Record<ChoixDecision, DecisionPermission> = {
  autoriser_une_fois: 'autorisee_une_fois',
  autoriser_pour_la_suite: 'autorisee_pour_la_suite',
  refuser: 'refusee',
};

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
    debutTourLe: agent.debutTourLe,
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
    const champs = validerAjustements(a);
    if (Object.keys(champs).length > 0) {
      throw new ErreurMetier('validation', 'Les ajustements sont invalides.', 400, champs as Record<string, string>);
    }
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
    const indisponible = fournisseur
      ? fournisseur.indisponibilite()
      : `Le fournisseur « ${parametres.modele.fournisseur} » n'est pas configuré.`;
    if (!fournisseur || indisponible) {
      const nom = parametres.modele.fournisseur === 'claude' ? 'Claude' : 'Le modèle local';
      throw new ErreurMetier('fournisseur_indisponible', `${nom} n'est pas disponible : ${indisponible}`, 422);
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
      attente: null,
      outilsEnCours: new Map(),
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
        verifierFournisseur: () => fournisseur.verifier(),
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

  // ---------------------------------------------------------------- Conversation (US4)

  /** Nouveau message de l'utilisateur : démarre un nouveau tour dans la même conversation (FR-023). */
  envoyerMessage(id: string, texte: string): void {
    const contenu = texte?.trim() ?? '';
    if (contenu === '') {
      throw new ErreurMetier('validation', 'Le message est vide.', 400, { texte: 'Le message est vide.' });
    }
    const agent = this.trouver(id);
    const etat = this.actifs.get(id);
    if (agent.statut !== 'attente_reponse' || !etat?.session) {
      throw new ErreurMetier(
        'transition_invalide',
        "On ne peut répondre à l'agent qu'une fois son tour terminé (« en attente d'une réponse »).",
        409,
      );
    }
    this.ajouterElement(id, { type: 'message_utilisateur', texte: contenu });
    const demarrer = () => {
      const a = this.trouver(id);
      if (a.statut !== 'en_file' && a.statut !== 'attente_reponse') return; // arrêté pendant l'attente
      a.debutTourLe = this.horodatage();
      this.changerStatut(a, 'en_cours');
      etat.session?.pousserMessage(contenu);
    };
    if (agent.parametres.modele.fournisseur === 'ollama') {
      const rang = this.ordonnanceur.demander(id, demarrer);
      if (rang !== null) this.changerStatut(this.trouver(id), 'en_file');
    } else {
      demarrer();
    }
  }

  /** Termine la conversation d'un agent qui attend une réponse (FR-024, US4-AC3). */
  terminer(id: string): void {
    const agent = this.trouver(id);
    if (agent.statut !== 'attente_reponse') {
      throw new ErreurMetier(
        'transition_invalide',
        "Seul un agent « en attente d'une réponse » peut être terminé.",
        409,
      );
    }
    const etat = this.actifs.get(id);
    this.actifs.delete(id);
    this.changerStatut(agent, 'termine');
    if (etat) {
      etat.termineDemande = true;
      etat.session?.terminer();
    }
  }

  // ---------------------------------------------------------------- Historique (US8)

  /**
   * Au démarrage du serveur : les agents qui étaient actifs passent « interrompu » (FR-030).
   * Aucun n'est repris ; leur conversation reste telle qu'enregistrée (US8-AC2).
   */
  interrompreAgentsActifs(): number {
    let n = 0;
    for (const agent of this.deps.depots.agents.lister()) {
      if (!estActif(agent.statut)) continue;
      const demande = this.deps.depots.demandes.enAttente(agent.id);
      if (demande) this.deps.depots.demandes.decider(demande.id, 'refusee', null, this.horodatage());
      agent.debutTourLe = null;
      this.changerStatut(agent, 'interrompu');
      n += 1;
    }
    return n;
  }

  /** Supprime définitivement un agent fini, avec sa conversation (FR-031, US8-AC3). */
  supprimer(id: string): void {
    const agent = this.trouver(id);
    if (estActif(agent.statut)) {
      throw new ErreurMetier(
        'transition_invalide',
        "Un agent actif ne peut pas être supprimé : arrêtez-le d'abord.",
        409,
      );
    }
    this.deps.depots.agents.supprimer(id);
    this.deps.diffuseur.diffuser({ type: 'agent_supprime', agentId: id });
  }

  // ---------------------------------------------------------------- Arrêt (US5)

  /** Arrête un agent actif : il cesse tout travail au plus tôt (FR-025, FR-022). */
  arreter(id: string): void {
    const agent = this.trouver(id);
    if (!estActif(agent.statut)) {
      throw new ErreurMetier('transition_invalide', "L'agent est déjà fini : il n'y a rien à arrêter.", 409);
    }
    const etat = this.actifs.get(id);
    const outilEnCours = etat ? [...etat.outilsEnCours.values()].at(-1) : undefined;
    this.changerStatut(agent, 'arrete');
    // La demande en attente est refusée : l'outil ne s'exécute pas (US5-AC2).
    const demande = this.deps.depots.demandes.enAttente(id);
    if (demande) this.trancher(id, demande, 'refusee', null, 'arret');
    this.ajouterElement(id, { type: 'arret', ...(outilEnCours ? { outilEnCours } : {}) });
    this.actifs.delete(id);
    this.libererPlace(id);
    void etat?.session?.arreter().catch(() => undefined);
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
        // Étape au-delà de la limite : le tour est en cours d'interruption, aucun outil ne s'exécute.
        if (this.actifs.get(agentId)?.limiteAtteinte) {
          return { type: 'refuser', message: "La limite d'étapes du tour est atteinte : l'outil n'est pas exécuté." };
        }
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
      demander: (appel, signal) => this.demanderPermission(agentId, appel, signal),
    };
  }

  // ---------------------------------------------------------------- Demandes de permission (US3)

  /** Crée la demande et attend la décision, sans délai d'expiration (US3-AC5). */
  private demanderPermission(agentId: string, appel: AppelOutil, signal: AbortSignal): Promise<ReponsePermission> {
    const etat = this.actifs.get(agentId);
    const agent = this.trouver(agentId);
    if (!etat || !estActif(agent.statut)) {
      return Promise.resolve({ autorise: false, message: "L'agent n'est plus actif." });
    }
    // Appel déjà abandonné par le SDK : refus immédiat, sans demande affichée (FR-022a).
    if (signal.aborted) {
      return Promise.resolve({ autorise: false, message: "La demande a été annulée : le tour a été interrompu." });
    }
    const demande: DemandePermission = {
      id: randomUUID(),
      agentId,
      toolUseId: appel.toolUseId,
      outil: appel.outil,
      parametres: appel.parametres,
      etat: 'en_attente',
      motif: null,
      creeeLe: this.horodatage(),
      decideeLe: null,
    };
    this.deps.depots.demandes.creer(demande);
    this.ajouterElement(agentId, {
      type: 'demande_permission',
      demandeId: demande.id,
      toolUseId: appel.toolUseId,
      outil: appel.outil,
      parametres: appel.parametres,
    });
    this.changerStatut(this.trouver(agentId), 'attente_permission');
    return new Promise<ReponsePermission>((resoudre) => {
      etat.attente = { demandeId: demande.id, resoudre };
      // Le SDK abandonne l'appel : la demande est refusée (FR-022a). L'arrêt la tranche lui-même
      // avant d'abandonner la session ; un abandon venu d'ailleurs est une interruption du tour.
      signal.addEventListener(
        'abort',
        () => {
          const statut = this.deps.depots.agents.trouver(agentId)?.statut;
          this.trancher(agentId, demande, 'refusee', null, statut && estActif(statut) ? 'interruption' : 'arret');
        },
        { once: true },
      );
    });
  }

  /** Décision de l'utilisateur sur une demande (route POST /api/agents/:id/permissions/:demandeId). */
  deciderPermission(agentId: string, demandeId: string, choix: ChoixDecision, motif?: string): { ignoree: boolean } {
    this.trouver(agentId);
    const demande = this.deps.depots.demandes.trouver(demandeId);
    if (!demande || demande.agentId !== agentId) throw new ErreurMetier('introuvable', 'Demande introuvable.', 404);
    const texteMotif = motif?.trim() ? motif.trim() : null;
    const decidee = this.trancher(agentId, demande, DECISIONS[choix], choix === 'refuser' ? texteMotif : null, 'utilisateur');
    return { ignoree: !decidee };
  }

  /** Enregistre une décision unique (FR-021) et débloque l'agent. Renvoie false si déjà décidée. */
  private trancher(
    agentId: string,
    demande: DemandePermission,
    decision: DecisionPermission,
    motif: string | null,
    origine: 'utilisateur' | 'arret' | 'interruption',
  ): boolean {
    if (!this.deps.depots.demandes.decider(demande.id, decision, motif, this.horodatage())) return false;
    this.ajouterElement(agentId, {
      type: 'decision_permission',
      demandeId: demande.id,
      decision,
      ...(motif ? { motif } : {}),
      origine,
    });
    const agent = this.trouver(agentId);
    if (decision === 'autorisee_pour_la_suite' && !agent.outilsAutorisesPourLaSuite.includes(demande.outil)) {
      agent.outilsAutorisesPourLaSuite = [...agent.outilsAutorisesPourLaSuite, demande.outil];
      this.deps.depots.agents.enregistrer(agent);
    }
    if (agent.statut === 'attente_permission') this.changerStatut(agent, 'en_cours');
    const etat = this.actifs.get(agentId);
    const attente = etat?.attente;
    if (etat && attente?.demandeId === demande.id) {
      etat.attente = null;
      attente.resoudre(
        decision === 'refusee'
          ? {
              autorise: false,
              message:
                origine === 'arret'
                  ? "La demande a été annulée : l'agent est arrêté."
                  : origine === 'interruption'
                    ? 'La demande a été annulée : le tour a été interrompu.'
                    : `L'utilisateur a refusé l'utilisation de l'outil ${demande.outil}.` +
                    (motif ? ` Motif : ${motif}` : ''),
            }
          : { autorise: true },
      );
    }
    return true;
  }

  // ---------------------------------------------------------------- Événements du moteur

  private surEvenement(agentId: string, e: EvenementMoteur): void {
    const etat = this.actifs.get(agentId);
    if (!etat) return;
    const agent = this.deps.depots.agents.trouver(agentId);
    if (!agent || !estActif(agent.statut)) return;

    switch (e.type) {
      case 'etape':
        // La limite est appliquée au début de l'étape N+1 : la N-ième étape, appels d'outils
        // compris, va au bout ; l'étape suivante n'est ni comptée ni autorisée à agir.
        if (etat.limiteAtteinte) return;
        if (etat.etapesDuTour >= agent.parametres.maxEtapesParTour) {
          etat.limiteAtteinte = true;
          void etat.session?.interrompreTour().catch(() => undefined);
          return;
        }
        etat.etapesDuTour += 1;
        agent.nbEtapes += 1;
        this.deps.depots.agents.enregistrer(agent);
        return;
      case 'message_agent':
        if (e.texte.trim() !== '') this.ajouterElement(agentId, { type: 'message_agent', texte: e.texte });
        return;
      case 'appel_outil':
        etat.outilsEnCours.set(e.toolUseId, e.outil);
        this.ajouterElement(agentId, {
          type: 'appel_outil',
          toolUseId: e.toolUseId,
          outil: e.outil,
          parametres: e.parametres,
        });
        return;
      case 'resultat_outil': {
        etat.outilsEnCours.delete(e.toolUseId);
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

  private passerEnErreur(agent: Agent, brut: string): void {
    const a = this.trouver(agent.id);
    if (!estActif(a.statut)) return;
    const message = masquerSecrets(brut);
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
