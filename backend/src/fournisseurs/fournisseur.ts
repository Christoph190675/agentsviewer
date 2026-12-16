// Fournisseurs de modèles (research R4) : Ollama local, Claude via l'API.

import type { Config } from '../config.js';
import type { Fournisseur } from '@pilote/shared';

export class ErreurFournisseur extends Error {}

export interface FournisseurModeles {
  readonly nom: Fournisseur;
  /** Environnement passé au processus de l'agent. Ne contient la clé Anthropic que pour Claude. */
  environnement(base: NodeJS.ProcessEnv): Record<string, string | undefined>;
}

/** Variables jamais transmises telles quelles à un agent : elles sont fixées par le fournisseur. */
const VARIABLES_SENSIBLES = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_BASE_URL'];

export function environnementFiltre(base: NodeJS.ProcessEnv): Record<string, string | undefined> {
  const env: Record<string, string | undefined> = { ...base };
  for (const v of VARIABLES_SENSIBLES) delete env[v];
  return env;
}

export class FournisseurOllama implements FournisseurModeles {
  readonly nom = 'ollama' as const;
  constructor(private readonly config: Pick<Config, 'ollamaUrl'>) {}

  environnement(base: NodeJS.ProcessEnv): Record<string, string | undefined> {
    return {
      ...environnementFiltre(base),
      ANTHROPIC_BASE_URL: this.config.ollamaUrl,
      ANTHROPIC_AUTH_TOKEN: 'ollama', // Ollama ignore la valeur, mais il en faut une
      ANTHROPIC_API_KEY: '',
      CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
    };
  }
}
