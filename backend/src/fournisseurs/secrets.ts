// Masquage des secrets dans tout texte montré à l'utilisateur ou enregistré (constitution VI).

/** Remplace les clés d'API Anthropic (sk-ant-…) par une mention neutre. */
export function masquerSecrets(texte: string): string {
  return texte.replace(/sk-ant-[\w-]+/g, '[clé masquée]');
}
