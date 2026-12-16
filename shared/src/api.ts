// Corps de requêtes et réponses REST (contracts/rest-api.md).

import type {
  Agent,
  ChoixModele,
  DemandePermission,
  ElementConversation,
  OutilDefinition,
} from './modeles.js';

export type CodeErreur =
  | 'validation'
  | 'introuvable'
  | 'transition_invalide'
  | 'nom_deja_utilise'
  | 'fournisseur_indisponible'
  | 'dossier_introuvable'
  | 'interne';

export interface ErreurApi {
  code: CodeErreur;
  message: string;
  champs?: Record<string, string>;
}

export interface DefinitionSaisie {
  nom: string;
  promptSysteme: string;
  outils: OutilDefinition[];
  dossierTravail: string;
  modele: ChoixModele;
  maxEtapesParTour: number | null;
}

export interface LancementAgent {
  definitionId: string;
  tache: string;
  ajustements?: Partial<Omit<DefinitionSaisie, 'nom'>>;
}

export interface DetailAgent {
  agent: Agent;
  elements: ElementConversation[];
  demandeEnAttente: DemandePermission | null;
}

export interface MessageAgent {
  texte: string;
}

export type ChoixDecision = 'autoriser_une_fois' | 'autoriser_pour_la_suite' | 'refuser';

export interface DecisionSaisie {
  decision: ChoixDecision;
  motif?: string;
}

export interface OutilPropose {
  nom: string;
  automatiquePossible: boolean;
}
