// US8 — Retrouver l'historique après un redémarrage (T065). Base dans un fichier temporaire,
// application recréée pour simuler le redémarrage du serveur.

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Agent, AgentResume, Definition, DetailAgent, ErreurApi } from '@pilote/shared';
import { construireApp, type Pilote } from '../../src/app.js';
import { lireConfig } from '../../src/config.js';
import { MoteurSimule } from '../support/moteur-simule.js';
import { Horloge } from '../support/banc.js';

describe('US8 — Historique après redémarrage', () => {
  let dossier: string;
  let horloge: Horloge;
  let moteur: MoteurSimule;
  let pilote: Pilote;

  const demarrer = async () => {
    moteur = new MoteurSimule();
    pilote = await construireApp({
      config: { ...lireConfig({}), cheminBase: join(dossier, 'pilote.db'), maxAgentsLocaux: 1 },
      moteur,
      maintenant: horloge.maintenant,
    });
  };
  const redemarrer = async () => {
    await pilote.app.close();
    horloge.avancer(60_000);
    await demarrer();
  };
  const lancer = async (definitionId: string, tache: string) =>
    (await pilote.app.inject({ method: 'POST', url: '/api/agents', payload: { definitionId, tache } })).json() as Agent;
  const detail = async (id: string) =>
    (await pilote.app.inject({ method: 'GET', url: `/api/agents/${id}` })).json() as DetailAgent;
  const liste = async () => (await pilote.app.inject({ method: 'GET', url: '/api/agents' })).json() as AgentResume[];

  beforeEach(async () => {
    dossier = mkdtempSync(join(tmpdir(), 'pilote-us8-'));
    horloge = new Horloge();
    await demarrer();
  });
  afterEach(async () => {
    await pilote.app.close();
    rmSync(dossier, { recursive: true, force: true });
  });

  const creerDefinition = async () =>
    (
      await pilote.app.inject({
        method: 'POST',
        url: '/api/definitions',
        payload: {
          nom: 'Résumeur',
          promptSysteme: 'p',
          outils: [
            { nom: 'Read', mode: 'automatique' },
            { nom: 'Write', mode: 'validation' },
          ],
          dossierTravail: dossier,
          modele: { fournisseur: 'ollama', nom: 'qwen3-8b-16k' },
          maxEtapesParTour: null,
        },
      })
    ).json() as Definition;

  it('US8-AC1 : les agents finis sont retrouvés avec statut, modèle, durée et conversation complète', async () => {
    const def = await creerDefinition();
    const termine = await lancer(def.id, 'à terminer');
    moteur.derniere.message('Résumé fait.');
    moteur.derniere.finTour();
    await pilote.app.inject({ method: 'POST', url: `/api/agents/${termine.id}/terminer` });
    horloge.avancer(1000);
    const enErreur = await lancer(def.id, 'à casser');
    horloge.avancer(2000);
    moteur.derniere.erreur('Ollama injoignable');
    const avant = await detail(termine.id);

    await redemarrer();

    const l = await liste();
    expect(l.map((a) => [a.id, a.statut])).toEqual([
      [enErreur.id, 'erreur'],
      [termine.id, 'termine'],
    ]);
    expect(l[0]).toMatchObject({ modele: { fournisseur: 'ollama', nom: 'qwen3-8b-16k' }, finiLe: '2026-12-16T10:00:03.000Z' });
    expect(await detail(termine.id)).toEqual(avant);
    expect((await detail(enErreur.id)).agent.messageErreur).toBe('Ollama injoignable');
    // Lecture seule : aucun message accepté.
    expect((await pilote.app.inject({ method: 'POST', url: `/api/agents/${termine.id}/messages`, payload: { texte: 'x' } })).statusCode).toBe(409);
    expect(moteur.sessions).toHaveLength(0);
  });

  it('US8-AC2 : les agents actifs à l’arrêt passent « interrompu », conversation conservée, sans reprise', async () => {
    const def = await creerDefinition();
    const enAttenteReponse = await lancer(def.id, 'a');
    moteur.derniere.finTour();
    const enAttentePermission = await lancer(def.id, 'b');
    void moteur.derniere.appelerOutil('Write', { file_path: join(dossier, 'x.md'), content: 'x' });
    const enFile = await lancer(def.id, 'c');
    expect((await detail(enFile.id)).agent.statut).toBe('en_file');
    const elementsAvant = (await detail(enAttentePermission.id)).elements;

    await redemarrer();

    for (const id of [enAttenteReponse.id, enAttentePermission.id, enFile.id]) {
      const d = await detail(id);
      expect(d.agent).toMatchObject({ statut: 'interrompu', finiLe: '2026-12-16T10:01:00.000Z', rangFile: null });
      expect(d.demandeEnAttente).toBeNull();
    }
    expect((await detail(enAttentePermission.id)).elements).toEqual(elementsAvant);
    expect(moteur.sessions).toHaveLength(0);
    const r = await pilote.app.inject({ method: 'POST', url: `/api/agents/${enAttenteReponse.id}/messages`, payload: { texte: 'reprends' } });
    expect(r.statusCode).toBe(409);
    expect((await pilote.app.inject({ method: 'POST', url: `/api/agents/${enFile.id}/arreter` })).statusCode).toBe(409);
  });

  it('US8-AC2 : un agent en cours est aussi interrompu', async () => {
    const def = await creerDefinition();
    const agent = await lancer(def.id, 'a');
    moteur.derniere.message('Je travaille…');
    await redemarrer();
    expect((await detail(agent.id)).agent.statut).toBe('interrompu');
    expect((await detail(agent.id)).elements.at(-1)).toMatchObject({ type: 'message_agent', texte: 'Je travaille…' });
  });

  it('US8-AC3 : un agent fini supprimé disparaît, y compris après redémarrage ; un agent actif ne peut pas l’être', async () => {
    const def = await creerDefinition();
    const actif = await lancer(def.id, 'actif');
    const r = await pilote.app.inject({ method: 'DELETE', url: `/api/agents/${actif.id}` });
    expect(r.statusCode).toBe(409);
    expect((r.json() as ErreurApi).code).toBe('transition_invalide');
    await pilote.app.inject({ method: 'POST', url: `/api/agents/${actif.id}/arreter` });
    expect((await pilote.app.inject({ method: 'DELETE', url: `/api/agents/${actif.id}` })).statusCode).toBe(204);
    expect(await liste()).toEqual([]);
    expect((await pilote.app.inject({ method: 'GET', url: `/api/agents/${actif.id}` })).statusCode).toBe(404);
    await redemarrer();
    expect(await liste()).toEqual([]);
    expect((await pilote.app.inject({ method: 'DELETE', url: `/api/agents/${actif.id}` })).statusCode).toBe(404);
  });

  it('US8-AC3 : la suppression est diffusée', async () => {
    const def = await creerDefinition();
    const agent = await lancer(def.id, 'a');
    await pilote.app.inject({ method: 'POST', url: `/api/agents/${agent.id}/arreter` });
    const recus: unknown[] = [];
    pilote.diffuseur.ajouter({ envoyer: (e) => recus.push(e) });
    await pilote.app.inject({ method: 'DELETE', url: `/api/agents/${agent.id}` });
    expect(recus).toContainEqual({ type: 'agent_supprime', agentId: agent.id });
  });
});
