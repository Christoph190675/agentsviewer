// Fournisseurs de modèles (research R4) : Ollama local, Claude via l'API.

import type { Fournisseur, ModeleDisponible } from '@pilote/shared';

export interface FournisseurModeles {
  readonly nom: Fournisseur;
  /** Raison pour laquelle le fournisseur ne peut pas être utilisé (connue sans appel réseau), ou null. */
  indisponibilite(): string | null;
  /** Modèles proposés au choix (US7-AC1 à AC3). Ne lève pas d'exception. */
  listerModeles(): Promise<ModeleDisponible[]>;
  /** Vérifie, juste avant un démarrage, que le fournisseur répond ; renvoie un message lisible sinon. */
  verifier(): Promise<string | null>;
  /** Environnement passé au processus de l'agent. Ne contient la clé Anthropic que pour Claude. */
  environnement(base: NodeJS.ProcessEnv): Record<string, string | undefined>;
}

export { environnementFiltre } from './environnement.js';
export { FournisseurOllama } from './ollama.js';
export { FournisseurClaude } from './claude.js';
