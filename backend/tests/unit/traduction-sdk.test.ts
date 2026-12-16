// Traduction des messages SDK (T022). Les fixtures de tests/fixtures/sdk sont des messages au
// format du SDK ; l'exploration T031 les remplace ou les complète par des messages réels.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { TraducteurSdk } from '../../src/moteur/traduction-sdk.js';
import type { EvenementMoteur } from '../../src/moteur/moteur-agent.js';

const fixture = (nom: string) =>
  JSON.parse(readFileSync(new URL(`../fixtures/sdk/${nom}.json`, import.meta.url), 'utf8')) as {
    type: string;
  }[];

const traduireTout = (t: TraducteurSdk, messages: { type: string }[]): EvenementMoteur[] =>
  messages.flatMap((m) => t.traduire(m));

describe('TraducteurSdk', () => {
  it('US1-AC2, US1-AC3 : textes, appels et résultats d’outils, une étape par message du modèle', () => {
    const evenements = traduireTout(new TraducteurSdk(false), fixture('tour-avec-outil'));
    expect(evenements).toEqual([
      { type: 'etape' },
      { type: 'message_agent', texte: 'Je liste les fichiers.' },
      { type: 'appel_outil', toolUseId: 'toolu_1', outil: 'Glob', parametres: { pattern: '**/*' } },
      { type: 'resultat_outil', toolUseId: 'toolu_1', texte: 'a.txt\nb.txt', estErreur: false },
      { type: 'etape' },
      { type: 'appel_outil', toolUseId: 'toolu_2', outil: 'Read', parametres: { file_path: 'C:\\Windows\\win.ini' } },
      {
        type: 'resultat_outil',
        toolUseId: 'toolu_2',
        texte: 'Accès refusé : hors du dossier de travail.',
        estErreur: true,
      },
      { type: 'etape' },
      { type: 'message_agent', texte: 'Deux fichiers trouvés.' },
      { type: 'fin_tour', coutSessionUsd: null },
    ]);
  });

  it('US1-AC6 : le coût n’est rapporté que pour Claude', () => {
    const evenements = traduireTout(new TraducteurSdk(true), fixture('tour-avec-outil'));
    expect(evenements.at(-1)).toEqual({ type: 'fin_tour', coutSessionUsd: 0.0123 });
  });

  it('un résultat en erreur devient une erreur lisible', () => {
    const [e] = new TraducteurSdk(false).traduire({
      type: 'result',
      subtype: 'error_during_execution',
      errors: ['API Error: Connection error.'],
    });
    expect(e).toEqual({ type: 'erreur', message: "L'agent s'est arrêté sur une erreur : API Error: Connection error." });
  });

  it('enregistrement réel Ollama (T031) : étapes par tour, interruption puis nouveau tour, sans erreur', () => {
    const messages = fixture('enregistrement-ollama') as { type: string; tour: number }[];
    const t = new TraducteurSdk(false);
    const parTour = new Map<number, EvenementMoteur[]>();
    for (const m of messages) {
      if (m.tour === 3 && m.type === 'assistant') t.interruptionDemandee = true; // comme le pilote à la limite
      parTour.set(m.tour, [...(parTour.get(m.tour) ?? []), ...t.traduire(m)]);
    }
    const compter = (tour: number, type: EvenementMoteur['type']) =>
      (parTour.get(tour) ?? []).filter((e) => e.type === type).length;
    // Un message du modèle arrive en deux morceaux (réflexion, puis texte ou outil) : une seule étape.
    expect([1, 2, 3, 4].map((n) => compter(n, 'etape'))).toEqual([4, 2, 1, 2]);
    expect([1, 2, 3, 4].map((n) => compter(n, 'fin_tour'))).toEqual([1, 1, 1, 1]);
    expect([1, 2, 3, 4].map((n) => compter(n, 'erreur'))).toEqual([0, 0, 0, 0]);
    expect(parTour.get(1)?.filter((e) => e.type === 'appel_outil').map((e) => 'outil' in e && e.outil)).toEqual([
      'Glob',
      'Read',
      'Write',
    ]);
    // Le coût rapporté pour Ollama est ignoré.
    expect(parTour.get(1)?.at(-1)).toEqual({ type: 'fin_tour', coutSessionUsd: null });
  });

  it('cas limite « limite d’étapes » : après interruption demandée, le résultat clôt le tour', () => {
    const t = new TraducteurSdk(false);
    t.interruptionDemandee = true;
    expect(t.traduire({ type: 'result', subtype: 'error_during_execution' })).toEqual([
      { type: 'fin_tour', coutSessionUsd: null },
    ]);
    expect(t.interruptionDemandee).toBe(false);
  });
});
