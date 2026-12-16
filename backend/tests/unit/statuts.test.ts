import { describe, expect, it } from 'vitest';
import { STATUTS_AGENT, STATUTS_DEFINITIFS, TRANSITIONS, transitionAutorisee } from '@pilote/shared';

describe('Transitions de statut (FR-013, FR-014)', () => {
  it('aucune sortie depuis un statut définitif', () => {
    for (const s of STATUTS_DEFINITIFS) expect(TRANSITIONS[s]).toEqual([]);
  });

  it('autorise les transitions de la table et elles seules', () => {
    expect(transitionAutorisee('en_cours', 'attente_reponse')).toBe(true);
    expect(transitionAutorisee('attente_reponse', 'termine')).toBe(true);
    expect(transitionAutorisee('en_file', 'en_cours')).toBe(true);
    expect(transitionAutorisee('en_cours', 'termine')).toBe(false);
    expect(transitionAutorisee('en_file', 'attente_reponse')).toBe(false);
    expect(transitionAutorisee('termine', 'en_cours')).toBe(false);
  });

  it('tout statut actif peut passer arrêté, erreur ou interrompu', () => {
    const actifs = STATUTS_AGENT.filter((s) => !STATUTS_DEFINITIFS.includes(s));
    for (const s of actifs) {
      for (const fin of ['arrete', 'erreur', 'interrompu'] as const) expect(transitionAutorisee(s, fin)).toBe(true);
    }
  });
});
