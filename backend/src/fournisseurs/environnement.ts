// Environnement transmis aux agents : filtré des variables sensibles (constitution VI).

/** Variables jamais transmises telles quelles à un agent : elles sont fixées par le fournisseur. */
const VARIABLES_SENSIBLES = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_BASE_URL'];

export function environnementFiltre(base: NodeJS.ProcessEnv): Record<string, string | undefined> {
  const env: Record<string, string | undefined> = { ...base };
  for (const v of VARIABLES_SENSIBLES) delete env[v];
  return env;
}
