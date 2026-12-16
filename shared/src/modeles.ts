// Entités partagées entre le serveur et le front (data-model.md).

import type { StatutAgent } from './statuts.js';

export type ModeOutil = 'automatique' | 'validation';

export interface OutilDefinition {
  nom: string;
  mode: ModeOutil;
}

export type Fournisseur = 'ollama' | 'claude';

export interface ChoixModele {
  fournisseur: Fournisseur;
  nom: string;
}

/** Outils intégrés du SDK proposés dans une définition. Bash n'est jamais automatique (FR-019b). */
export const OUTILS_PROPOSES = [
  'Read',
  'Write',
  'Edit',
  'Glob',
  'Grep',
  'Bash',
  'WebFetch',
  'WebSearch',
  'TodoWrite',
] as const;

export const OUTILS_JAMAIS_AUTOMATIQUES: readonly string[] = ['Bash'];

export const MAX_ETAPES_PAR_TOUR_DEFAUT = 20;

export interface Definition {
  id: string;
  nom: string;
  promptSysteme: string;
  outils: OutilDefinition[];
  dossierTravail: string;
  modele: ChoixModele;
  maxEtapesParTour: number | null;
  creeLe: string;
  modifieLe: string;
}

/** Valeurs effectives d'un lancement, figées (FR-006). */
export interface ParametresLancement {
  promptSysteme: string;
  outils: OutilDefinition[];
  dossierTravail: string;
  modele: ChoixModele;
  maxEtapesParTour: number;
}

export interface Agent {
  id: string;
  definitionId: string | null;
  nomDefinition: string;
  parametres: ParametresLancement;
  tache: string;
  statut: StatutAgent;
  rangFile: number | null;
  outilsAutorisesPourLaSuite: string[];
  lanceLe: string;
  finiLe: string | null;
  debutTourLe: string | null;
  derniereActiviteLe: string | null;
  nbTours: number;
  nbEtapes: number;
  coutUsd: number | null;
  messageErreur: string | null;
}

/** Ligne du tableau de bord (contrat REST `AgentResume`). */
export interface AgentResume {
  id: string;
  nomDefinition: string;
  debutTache: string;
  statut: StatutAgent;
  rangFile: number | null;
  modele: ChoixModele;
  lanceLe: string;
  finiLe: string | null;
  /** Démarrage effectif du tour en cours (hors attente en file), null hors tour (FR-009). */
  debutTourLe: string | null;
  attendUtilisateur: boolean;
}

export type DecisionPermission = 'autorisee_une_fois' | 'autorisee_pour_la_suite' | 'refusee';

export type ContenuElement =
  | { type: 'message_utilisateur'; texte: string }
  | { type: 'message_agent'; texte: string }
  | { type: 'appel_outil'; toolUseId: string; outil: string; parametres: Record<string, unknown> }
  | { type: 'resultat_outil'; toolUseId: string; texte: string; estErreur: boolean; tronque: boolean }
  | {
      type: 'demande_permission';
      demandeId: string;
      toolUseId: string;
      outil: string;
      parametres: Record<string, unknown>;
    }
  | {
      type: 'decision_permission';
      demandeId: string;
      decision: DecisionPermission;
      motif?: string;
      /** Qui a tranché : l'utilisateur, l'arrêt de l'agent, ou la fin du tour sur la limite (FR-022a). */
      origine: 'utilisateur' | 'arret' | 'interruption';
    }
  | {
      type: 'refus_automatique';
      toolUseId: string;
      outil: string;
      raison: 'outil_non_disponible' | 'hors_dossier';
      chemin?: string;
    }
  | { type: 'fin_tour'; nbEtapes: number; dureeMs: number; coutUsd?: number; limiteAtteinte: boolean }
  | { type: 'erreur'; message: string }
  | { type: 'arret'; outilEnCours?: string };

export type TypeElement = ContenuElement['type'];

export type ElementConversation = ContenuElement & {
  agentId: string;
  seq: number;
  horodatage: string;
};

export type EtatDemande = 'en_attente' | DecisionPermission;

export interface DemandePermission {
  id: string;
  agentId: string;
  toolUseId: string;
  outil: string;
  parametres: Record<string, unknown>;
  etat: EtatDemande;
  motif: string | null;
  creeeLe: string;
  decideeLe: string | null;
}

export interface ModeleDisponible {
  fournisseur: Fournisseur;
  nom: string;
  disponible: boolean;
  raison?: string;
}

/** Taille maximale stockée d'un résultat d'outil (data-model). */
export const TAILLE_MAX_RESULTAT = 200_000;
