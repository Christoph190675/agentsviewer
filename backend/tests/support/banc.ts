// Banc d'essai : app complète avec MoteurSimule, base :memory:, horloge factice et client WebSocket.

import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import WebSocket from 'ws';
import type { AddressInfo } from 'node:net';
import type { Definition, DefinitionSaisie, Evenement } from '@pilote/shared';
import { construireApp, type Pilote } from '../../src/app.js';
import { lireConfig } from '../../src/config.js';
import { MoteurSimule } from './moteur-simule.js';

export class Horloge {
  constructor(private t = Date.parse('2026-12-16T10:00:00.000Z')) {}
  maintenant = (): Date => new Date(this.t);
  avancer(ms: number): void {
    this.t += ms;
  }
}

export interface Banc extends Pilote {
  moteur: MoteurSimule;
  horloge: Horloge;
  dossier: string;
  creerDefinition(saisie?: Partial<DefinitionSaisie>): Promise<Definition>;
  fermer(): Promise<void>;
}

export interface OptionsBanc {
  /** Une clé d'API (factice) est configurée : Claude est disponible. */
  avecClaude?: boolean;
  maxAgentsLocaux?: number;
  /** Adresse d'Ollama (un faux serveur dans les tests US7). */
  ollamaUrl?: string;
}

export async function creerBanc(options: OptionsBanc = {}): Promise<Banc> {
  const moteur = new MoteurSimule();
  const horloge = new Horloge();
  const config = {
    ...lireConfig({}),
    cheminBase: ':memory:',
    maxAgentsLocaux: options.maxAgentsLocaux ?? 1,
    anthropicApiKey: options.avecClaude ? 'sk-ant-cle-de-test' : null,
    ...(options.ollamaUrl ? { ollamaUrl: options.ollamaUrl } : {}),
  };
  const pilote = await construireApp({
    config,
    moteur,
    maintenant: horloge.maintenant,
  });
  const dossier = mkdtempSync(join(tmpdir(), 'pilote-test-'));
  let n = 0;
  return {
    ...pilote,
    moteur,
    horloge,
    dossier,
    async creerDefinition(saisie = {}) {
      const r = await pilote.app.inject({
        method: 'POST',
        url: '/api/definitions',
        payload: {
          nom: `Agent ${++n}`,
          promptSysteme: 'Tu es un agent de test.',
          outils: [
            { nom: 'Read', mode: 'automatique' },
            { nom: 'Write', mode: 'validation' },
          ],
          dossierTravail: dossier,
          modele: { fournisseur: 'ollama', nom: 'qwen3-8b-16k' },
          maxEtapesParTour: null,
          ...saisie,
        },
      });
      if (r.statusCode !== 201) throw new Error(`Création de définition refusée : ${r.body}`);
      return r.json() as Definition;
    },
    fermer: () => pilote.app.close(),
  };
}

/** Client WebSocket réel sur un port éphémère de 127.0.0.1. */
export async function connecterWs(pilote: Pilote): Promise<{ recus: Evenement[]; fermer: () => void; attendre: (n: number) => Promise<void> }> {
  if (!pilote.app.server.listening) await pilote.app.listen({ host: '127.0.0.1', port: 0 });
  const { port } = pilote.app.server.address() as AddressInfo;
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  const recus: Evenement[] = [];
  ws.on('message', (d) => recus.push(JSON.parse(String(d)) as Evenement));
  await new Promise<void>((ok, ko) => {
    ws.once('open', () => ok());
    ws.once('error', ko);
  });
  const attendre = async (nb: number) => {
    for (let i = 0; i < 200 && recus.length < nb; i++) await new Promise((r) => setTimeout(r, 10));
    if (recus.length < nb) throw new Error(`Attendu ${nb} événements, reçu ${recus.length}`);
  };
  return { recus, fermer: () => ws.close(), attendre };
}
