// Dépôts SQL écrits à la main : définitions, agents, éléments de conversation, demandes de permission.

import type {
  Agent,
  ContenuElement,
  Definition,
  DemandePermission,
  ElementConversation,
  EtatDemande,
} from '@pilote/shared';
import type { Base } from './base.js';

type Ligne = Record<string, unknown>;

const json = (v: unknown): string => JSON.stringify(v);
const lire = <T>(v: unknown): T => JSON.parse(String(v)) as T;
const texteOuNull = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));

export class ErreurNomDejaUtilise extends Error {}

// ---------------------------------------------------------------- Définitions

function versDefinition(l: Ligne): Definition {
  return {
    id: String(l.id),
    nom: String(l.nom),
    promptSysteme: String(l.prompt_systeme),
    outils: lire(l.outils),
    dossierTravail: String(l.dossier_travail),
    modele: lire(l.modele),
    maxEtapesParTour: l.max_etapes_par_tour === null ? null : Number(l.max_etapes_par_tour),
    creeLe: String(l.cree_le),
    modifieLe: String(l.modifie_le),
  };
}

export class DepotDefinitions {
  constructor(private readonly base: Base) {}

  lister(): Definition[] {
    return (this.base.prepare('SELECT * FROM definitions ORDER BY nom_cle').all() as Ligne[]).map(versDefinition);
  }

  trouver(id: string): Definition | null {
    const l = this.base.prepare('SELECT * FROM definitions WHERE id = ?').get(id) as Ligne | undefined;
    return l ? versDefinition(l) : null;
  }

  nomUtilise(nom: string, saufId?: string): boolean {
    const l = this.base
      .prepare('SELECT id FROM definitions WHERE nom_cle = ? AND id <> ?')
      .get(nom.trim().toLowerCase(), saufId ?? '') as Ligne | undefined;
    return l !== undefined;
  }

  enregistrer(d: Definition): void {
    if (this.nomUtilise(d.nom, d.id)) throw new ErreurNomDejaUtilise(d.nom);
    this.base
      .prepare(
        `INSERT INTO definitions (id, nom, nom_cle, prompt_systeme, outils, dossier_travail, modele,
           max_etapes_par_tour, cree_le, modifie_le)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET nom = excluded.nom, nom_cle = excluded.nom_cle,
           prompt_systeme = excluded.prompt_systeme, outils = excluded.outils,
           dossier_travail = excluded.dossier_travail, modele = excluded.modele,
           max_etapes_par_tour = excluded.max_etapes_par_tour, modifie_le = excluded.modifie_le`,
      )
      .run(
        d.id,
        d.nom.trim(),
        d.nom.trim().toLowerCase(),
        d.promptSysteme,
        json(d.outils),
        d.dossierTravail,
        json(d.modele),
        d.maxEtapesParTour,
        d.creeLe,
        d.modifieLe,
      );
  }

  supprimer(id: string): boolean {
    return Number(this.base.prepare('DELETE FROM definitions WHERE id = ?').run(id).changes) > 0;
  }
}

// ---------------------------------------------------------------- Agents

function versAgent(l: Ligne): Agent {
  return {
    id: String(l.id),
    definitionId: texteOuNull(l.definition_id),
    nomDefinition: String(l.nom_definition),
    parametres: lire(l.parametres),
    tache: String(l.tache),
    statut: String(l.statut) as Agent['statut'],
    rangFile: null,
    outilsAutorisesPourLaSuite: lire(l.outils_autorises_pour_la_suite),
    lanceLe: String(l.lance_le),
    finiLe: texteOuNull(l.fini_le),
    debutTourLe: texteOuNull(l.debut_tour_le),
    derniereActiviteLe: texteOuNull(l.derniere_activite_le),
    nbTours: Number(l.nb_tours),
    nbEtapes: Number(l.nb_etapes),
    coutUsd: l.cout_usd === null ? null : Number(l.cout_usd),
    messageErreur: texteOuNull(l.message_erreur),
  };
}

export class DepotAgents {
  constructor(private readonly base: Base) {}

  /** Du plus récent au plus ancien (US2-AC1). */
  lister(): Agent[] {
    return (this.base.prepare('SELECT * FROM agents ORDER BY lance_le DESC, rowid DESC').all() as Ligne[]).map(
      versAgent,
    );
  }

  trouver(id: string): Agent | null {
    const l = this.base.prepare('SELECT * FROM agents WHERE id = ?').get(id) as Ligne | undefined;
    return l ? versAgent(l) : null;
  }

  enregistrer(a: Agent): void {
    this.base
      .prepare(
        `INSERT INTO agents (id, definition_id, nom_definition, parametres, tache, statut,
           outils_autorises_pour_la_suite, lance_le, fini_le, debut_tour_le, derniere_activite_le,
           nb_tours, nb_etapes, cout_usd, message_erreur)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET statut = excluded.statut,
           outils_autorises_pour_la_suite = excluded.outils_autorises_pour_la_suite,
           fini_le = excluded.fini_le, debut_tour_le = excluded.debut_tour_le,
           derniere_activite_le = excluded.derniere_activite_le, nb_tours = excluded.nb_tours,
           nb_etapes = excluded.nb_etapes, cout_usd = excluded.cout_usd,
           message_erreur = excluded.message_erreur`,
      )
      .run(
        a.id,
        a.definitionId,
        a.nomDefinition,
        json(a.parametres),
        a.tache,
        a.statut,
        json(a.outilsAutorisesPourLaSuite),
        a.lanceLe,
        a.finiLe,
        a.debutTourLe,
        a.derniereActiviteLe,
        a.nbTours,
        a.nbEtapes,
        a.coutUsd,
        a.messageErreur,
      );
  }

  /** Supprime l'agent, ses éléments et ses demandes. */
  supprimer(id: string): boolean {
    this.base.exec('BEGIN');
    try {
      this.base.prepare('DELETE FROM elements WHERE agent_id = ?').run(id);
      this.base.prepare('DELETE FROM demandes WHERE agent_id = ?').run(id);
      const n = Number(this.base.prepare('DELETE FROM agents WHERE id = ?').run(id).changes);
      this.base.exec('COMMIT');
      return n > 0;
    } catch (e) {
      this.base.exec('ROLLBACK');
      throw e;
    }
  }
}

// ---------------------------------------------------------------- Éléments de conversation

export class DepotElements {
  constructor(private readonly base: Base) {}

  /** Ajoute un élément avec le seq suivant, sans trou (data-model). */
  ajouter(agentId: string, contenu: ContenuElement, horodatage: string): ElementConversation {
    const l = this.base
      .prepare('SELECT COALESCE(MAX(seq), 0) AS dernier FROM elements WHERE agent_id = ?')
      .get(agentId) as { dernier: number };
    const seq = Number(l.dernier) + 1;
    this.base
      .prepare('INSERT INTO elements (agent_id, seq, horodatage, type, contenu) VALUES (?, ?, ?, ?, ?)')
      .run(agentId, seq, horodatage, contenu.type, json(contenu));
    return { ...contenu, agentId, seq, horodatage };
  }

  lister(agentId: string): ElementConversation[] {
    const lignes = this.base
      .prepare('SELECT seq, horodatage, contenu FROM elements WHERE agent_id = ? ORDER BY seq')
      .all(agentId) as Ligne[];
    return lignes.map((l) => ({
      ...lire<ContenuElement>(l.contenu),
      agentId,
      seq: Number(l.seq),
      horodatage: String(l.horodatage),
    }));
  }
}

// ---------------------------------------------------------------- Demandes de permission

function versDemande(l: Ligne): DemandePermission {
  return {
    id: String(l.id),
    agentId: String(l.agent_id),
    toolUseId: String(l.tool_use_id),
    outil: String(l.outil),
    parametres: lire(l.parametres),
    etat: String(l.etat) as EtatDemande,
    motif: texteOuNull(l.motif),
    creeeLe: String(l.creee_le),
    decideeLe: texteOuNull(l.decidee_le),
  };
}

export class DepotDemandes {
  constructor(private readonly base: Base) {}

  creer(d: DemandePermission): void {
    this.base
      .prepare(
        `INSERT INTO demandes (id, agent_id, tool_use_id, outil, parametres, etat, motif, creee_le, decidee_le)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(d.id, d.agentId, d.toolUseId, d.outil, json(d.parametres), d.etat, d.motif, d.creeeLe, d.decideeLe);
  }

  trouver(id: string): DemandePermission | null {
    const l = this.base.prepare('SELECT * FROM demandes WHERE id = ?').get(id) as Ligne | undefined;
    return l ? versDemande(l) : null;
  }

  enAttente(agentId: string): DemandePermission | null {
    const l = this.base
      .prepare("SELECT * FROM demandes WHERE agent_id = ? AND etat = 'en_attente'")
      .get(agentId) as Ligne | undefined;
    return l ? versDemande(l) : null;
  }

  /** Passe une demande en attente à un état décidé ; renvoie false si elle était déjà décidée (FR-021). */
  decider(id: string, etat: Exclude<EtatDemande, 'en_attente'>, motif: string | null, le: string): boolean {
    const r = this.base
      .prepare("UPDATE demandes SET etat = ?, motif = ?, decidee_le = ? WHERE id = ? AND etat = 'en_attente'")
      .run(etat, motif, le, id);
    return Number(r.changes) > 0;
  }
}

export interface Depots {
  definitions: DepotDefinitions;
  agents: DepotAgents;
  elements: DepotElements;
  demandes: DepotDemandes;
}

export function creerDepots(base: Base): Depots {
  return {
    definitions: new DepotDefinitions(base),
    agents: new DepotAgents(base),
    elements: new DepotElements(base),
    demandes: new DepotDemandes(base),
  };
}
