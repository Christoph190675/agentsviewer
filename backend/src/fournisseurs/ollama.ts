// Fournisseur local : Ollama au format de l'API Anthropic (research R4, US7-AC1, US7-AC4).

import type { ModeleDisponible } from '@pilote/shared';
import type { Config } from '../config.js';
import { environnementFiltre } from './environnement.js';
import type { FournisseurModeles } from './fournisseur.js';

/** Délai de la vérification d'Ollama : une simple liste, qui répond vite même sur CPU. */
const DELAI_VERIFICATION_MS = 5_000;

export function messageOllamaInjoignable(url: string): string {
  return `Ollama injoignable à ${url}. Vérifiez qu'Ollama est démarré.`;
}

export class FournisseurOllama implements FournisseurModeles {
  readonly nom = 'ollama' as const;

  constructor(
    private readonly config: Pick<Config, 'ollamaUrl'>,
    private readonly recuperer: typeof fetch = fetch,
  ) {}

  indisponibilite(): string | null {
    return null; // connue seulement en interrogeant Ollama (verifier)
  }

  private async tags(): Promise<string[]> {
    const r = await this.recuperer(`${this.config.ollamaUrl}/api/tags`, {
      signal: AbortSignal.timeout(DELAI_VERIFICATION_MS),
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const corps = (await r.json()) as { models?: { name?: unknown }[] };
    return (corps.models ?? []).map((m) => String(m.name ?? '')).filter((n) => n !== '');
  }

  async listerModeles(): Promise<ModeleDisponible[]> {
    try {
      // « qwen3-8b-16k:latest » est proposé sous le nom court, accepté par Ollama.
      const noms = (await this.tags()).map((n) => n.replace(/:latest$/, ''));
      return [...new Set(noms)].sort().map((nom) => ({ fournisseur: 'ollama', nom, disponible: true }));
    } catch {
      return [];
    }
  }

  async verifier(): Promise<string | null> {
    try {
      await this.tags();
      return null;
    } catch {
      return messageOllamaInjoignable(this.config.ollamaUrl);
    }
  }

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
