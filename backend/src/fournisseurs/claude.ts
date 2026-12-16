// Fournisseur Claude via l'API Anthropic (research R4, US7-AC2, US7-AC3).
// La clé vient de l'environnement du serveur ; elle n'est transmise qu'aux agents Claude et n'est
// jamais renvoyée au front (FR-027, constitution VI).

import type { ModeleDisponible } from '@pilote/shared';
import type { Config } from '../config.js';
import { environnementFiltre } from './environnement.js';
import type { FournisseurModeles } from './fournisseur.js';

export const RAISON_SANS_CLE =
  "Aucune clé d'API Anthropic n'est configurée sur le serveur (variable ANTHROPIC_API_KEY du fichier .env).";

export class FournisseurClaude implements FournisseurModeles {
  readonly nom = 'claude' as const;

  constructor(private readonly config: Pick<Config, 'anthropicApiKey' | 'claudeModeles'>) {}

  indisponibilite(): string | null {
    return this.config.anthropicApiKey ? null : RAISON_SANS_CLE;
  }

  async listerModeles(): Promise<ModeleDisponible[]> {
    const raison = this.indisponibilite();
    return this.config.claudeModeles.map((nom) => ({
      fournisseur: 'claude',
      nom,
      disponible: raison === null,
      ...(raison ? { raison } : {}),
    }));
  }

  async verifier(): Promise<string | null> {
    return this.indisponibilite();
  }

  environnement(base: NodeJS.ProcessEnv): Record<string, string | undefined> {
    return {
      ...environnementFiltre(base),
      ANTHROPIC_API_KEY: this.config.anthropicApiKey ?? '',
      CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
    };
  }
}
