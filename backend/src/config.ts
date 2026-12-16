// Configuration du serveur, lue dans l'environnement (voir .env.example).
// La clé d'API Anthropic n'est jamais journalisée ni renvoyée au front (constitution VI).

export interface Config {
  port: number;
  /** Toujours 127.0.0.1 : l'application n'est accessible que depuis ce poste (FR-032). */
  hote: '127.0.0.1';
  ollamaUrl: string;
  anthropicApiKey: string | null;
  claudeModeles: string[];
  maxAgentsLocaux: number;
  /** Chemin du fichier SQLite, ou ':memory:' pour les tests. */
  cheminBase: string;
}

export class ErreurConfig extends Error {}

function entierPositif(valeur: string | undefined, nom: string, defaut: number): number {
  if (valeur === undefined || valeur.trim() === '') return defaut;
  const n = Number(valeur);
  if (!Number.isInteger(n) || n < 1) {
    throw new ErreurConfig(`${nom} doit être un entier supérieur ou égal à 1 (valeur reçue : « ${valeur} »).`);
  }
  return n;
}

export function lireConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const cle = env.ANTHROPIC_API_KEY?.trim();
  return {
    port: entierPositif(env.PILOTE_PORT, 'PILOTE_PORT', 3000),
    hote: '127.0.0.1',
    ollamaUrl: (env.OLLAMA_URL?.trim() || 'http://localhost:11434').replace(/\/+$/, ''),
    anthropicApiKey: cle ? cle : null,
    claudeModeles: (env.CLAUDE_MODELES?.trim() || 'claude-sonnet-5-5,claude-opus-5-5,claude-haiku-5-5')
      .split(',')
      .map((m) => m.trim())
      .filter((m) => m !== ''),
    maxAgentsLocaux: entierPositif(env.PILOTE_MAX_AGENTS_LOCAUX, 'PILOTE_MAX_AGENTS_LOCAUX', 1),
    cheminBase: env.PILOTE_BASE?.trim() || 'data/pilote.db',
  };
}
