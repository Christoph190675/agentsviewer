// Port « moteur d'agent » (research R8) : le service d'agents ne dépend que de cette interface.
// Deux implémentations : MoteurSdk (Claude Agent SDK) et MoteurSimule (tests, sans modèle).

import type { ParametresLancement } from '@pilote/shared';

export interface AppelOutil {
  toolUseId: string;
  outil: string;
  parametres: Record<string, unknown>;
}

/** Décision immédiate sur un appel d'outil (research R3). Ne doit jamais attendre l'utilisateur. */
export type DecisionImmediate =
  | { type: 'autoriser' }
  | { type: 'refuser'; message: string }
  | { type: 'demander' };

/** Réponse de l'utilisateur à une demande de permission. */
export type ReponsePermission = { autorise: true } | { autorise: false; message: string };

export interface PolitiqueOutils {
  /** Tranche immédiatement (hook PreToolUse). */
  decider(appel: AppelOutil): DecisionImmediate;
  /** Attend, sans délai, la décision de l'utilisateur (canUseTool). Le signal annule l'attente. */
  demander(appel: AppelOutil, signal: AbortSignal): Promise<ReponsePermission>;
}

/** Événements normalisés émis par un moteur, dans l'ordre de leur production. */
export type EvenementMoteur =
  | { type: 'etape' }
  | { type: 'message_agent'; texte: string }
  | { type: 'appel_outil'; toolUseId: string; outil: string; parametres: Record<string, unknown> }
  | { type: 'resultat_outil'; toolUseId: string; texte: string; estErreur: boolean }
  /** Fin d'un tour. `coutSessionUsd` : coût cumulé de la session tel que rapporté (null pour Ollama). */
  | { type: 'fin_tour'; coutSessionUsd: number | null }
  | { type: 'erreur'; message: string }
  /** Le moteur n'émettra plus rien (entrée fermée, arrêt ou erreur fatale). */
  | { type: 'fin' };

export interface OptionsDemarrage {
  parametres: ParametresLancement;
  tache: string;
  env: Record<string, string | undefined>;
  politique: PolitiqueOutils;
  surEvenement: (e: EvenementMoteur) => void;
  /**
   * Vérification du fournisseur avant le premier appel au modèle (US7-AC4) : un message lisible
   * s'il est indisponible, ce qui termine la session sur une erreur sans appeler le modèle.
   */
  verifierFournisseur?: () => Promise<string | null>;
}

export interface SessionMoteur {
  /** Pousse un message de l'utilisateur : démarre un nouveau tour. */
  pousserMessage(texte: string): void;
  /** Interrompt le tour en cours, la conversation restant ouverte (limite d'étapes, research R2). */
  interrompreTour(): Promise<void>;
  /** Ferme l'entrée : la conversation se termine (US4-AC3). */
  terminer(): void;
  /** Arrête tout au plus tôt (US5). */
  arreter(): Promise<void>;
}

export interface MoteurAgent {
  demarrer(options: OptionsDemarrage): SessionMoteur;
}
