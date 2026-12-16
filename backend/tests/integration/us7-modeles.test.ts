// US7 — Choisir le modèle de chaque agent (T060). Ollama est remplacé par un faux serveur HTTP
// local ; aucun modèle n'est jamais appelé.

import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Agent, AgentResume, DetailAgent, ModeleDisponible } from '@pilote/shared';
import { connecterWs, creerBanc, type Banc } from '../support/banc.js';
import { construireApp, type Pilote } from '../../src/app.js';
import { lireConfig } from '../../src/config.js';
import { MoteurSdk, messageErreurLisible } from '../../src/moteur/moteur-sdk.js';

/** Faux Ollama : répond à /api/tags comme le vrai. */
async function fauxOllama(modeles: string[]): Promise<{ url: string; fermer: () => Promise<void> }> {
  const serveur: Server = createServer((req, rep) => {
    if (req.url === '/api/tags') {
      rep.writeHead(200, { 'content-type': 'application/json' });
      rep.end(JSON.stringify({ models: modeles.map((name) => ({ name, model: name })) }));
    } else {
      rep.writeHead(404).end();
    }
  });
  await new Promise<void>((ok) => serveur.listen(0, '127.0.0.1', ok));
  const { port } = serveur.address() as AddressInfo;
  return { url: `http://127.0.0.1:${port}`, fermer: () => new Promise((ok) => serveur.close(() => ok())) };
}

/** Une adresse où rien n'écoute. */
async function adresseMorte(): Promise<string> {
  const o = await fauxOllama([]);
  await o.fermer();
  return o.url;
}

describe('US7 — Modèles', () => {
  let banc: Banc | undefined;
  let ollama: { url: string; fermer: () => Promise<void> } | undefined;
  afterEach(async () => {
    await banc?.fermer();
    await ollama?.fermer();
    banc = undefined;
    ollama = undefined;
  });

  const modeles = async () => (await banc!.app.inject({ method: 'GET', url: '/api/modeles' })).json() as ModeleDisponible[];
  const lancerSur = async (fournisseur: 'ollama' | 'claude', nom: string) => {
    const def = await banc!.creerDefinition({ modele: { fournisseur, nom } });
    return banc!.app.inject({ method: 'POST', url: '/api/agents', payload: { definitionId: def.id, tache: 't' } });
  };

  it('US7-AC1 : la liste propose les modèles installés dans Ollama', async () => {
    ollama = await fauxOllama(['qwen3-8b-16k:latest', 'qwen3:4b']);
    banc = await creerBanc({ ollamaUrl: ollama.url });
    const locaux = (await modeles()).filter((m) => m.fournisseur === 'ollama');
    expect(locaux).toEqual([
      { fournisseur: 'ollama', nom: 'qwen3-8b-16k', disponible: true },
      { fournisseur: 'ollama', nom: 'qwen3:4b', disponible: true },
    ]);
  });

  it('US7-AC1 : Ollama injoignable → aucun modèle local, sans erreur', async () => {
    banc = await creerBanc({ ollamaUrl: await adresseMorte() });
    expect((await modeles()).filter((m) => m.fournisseur === 'ollama')).toEqual([]);
  });

  it('US7-AC2 : avec une clé, les modèles Claude sont proposés et l’agent utilise Claude', async () => {
    banc = await creerBanc({ avecClaude: true, ollamaUrl: await adresseMorte() });
    const claude = (await modeles()).filter((m) => m.fournisseur === 'claude');
    expect(claude.map((m) => m.nom)).toEqual(['claude-sonnet-5-5', 'claude-opus-5-5', 'claude-haiku-5-5']);
    expect(claude.every((m) => m.disponible)).toBe(true);
    const r = await lancerSur('claude', 'claude-sonnet-5-5');
    expect(r.statusCode).toBe(201);
    const { env, parametres } = banc.moteur.derniere.options;
    expect(parametres.modele).toEqual({ fournisseur: 'claude', nom: 'claude-sonnet-5-5' });
    expect(env.ANTHROPIC_API_KEY).toBe('sk-ant-cle-de-test');
    expect(env.ANTHROPIC_BASE_URL).toBeUndefined();
    expect(env.ANTHROPIC_AUTH_TOKEN).toBeUndefined();
  });

  it('US7-AC2 : le coût d’un agent Claude est cumulé sur ses tours', async () => {
    banc = await creerBanc({ avecClaude: true });
    const agent = (await lancerSur('claude', 'claude-sonnet-5-5')).json() as Agent;
    expect(agent.coutUsd).toBe(0);
    const s = banc.moteur.derniere;
    s.finTour(0.02);
    await banc.app.inject({ method: 'POST', url: `/api/agents/${agent.id}/messages`, payload: { texte: 'encore' } });
    s.finTour(0.05);
    const d = (await banc.app.inject({ method: 'GET', url: `/api/agents/${agent.id}` })).json() as DetailAgent;
    expect(d.agent.coutUsd).toBe(0.05);
    const couts = d.elements.filter((e) => e.type === 'fin_tour').map((e) => ('coutUsd' in e ? (e.coutUsd ?? 0) : 0));
    expect(couts[0]).toBeCloseTo(0.02, 10);
    expect(couts[1]).toBeCloseTo(0.03, 10);
  });

  it('US7-AC3 : sans clé, Claude est indisponible avec la raison et un lancement est refusé', async () => {
    banc = await creerBanc({ ollamaUrl: await adresseMorte() });
    const claude = (await modeles()).filter((m) => m.fournisseur === 'claude');
    expect(claude.length).toBeGreaterThan(0);
    for (const m of claude) {
      expect(m.disponible).toBe(false);
      expect(m.raison).toContain("Aucune clé d'API Anthropic");
    }
    const r = await lancerSur('claude', 'claude-sonnet-5-5');
    expect(r.statusCode).toBe(422);
    expect(r.json()).toMatchObject({ code: 'fournisseur_indisponible', message: expect.stringContaining('Claude') });
    expect(banc.service.lister()).toHaveLength(0);
  });

  it('US7-AC4 : Ollama injoignable au lancement → l’agent passe « erreur » avec un message lisible', async () => {
    const url = await adresseMorte();
    const dossier = mkdtempSync(join(tmpdir(), 'pilote-us7-'));
    // Vrai moteur SDK : la vérification d'Ollama échoue avant tout appel au modèle.
    const pilote: Pilote = await construireApp({
      config: { ...lireConfig({}), cheminBase: ':memory:', ollamaUrl: url },
      moteur: new MoteurSdk(),
    });
    try {
      const def = await pilote.app.inject({
        method: 'POST',
        url: '/api/definitions',
        payload: {
          nom: 'Local',
          promptSysteme: 'p',
          outils: [{ nom: 'Read', mode: 'automatique' }],
          dossierTravail: dossier,
          modele: { fournisseur: 'ollama', nom: 'qwen3-8b-16k' },
          maxEtapesParTour: null,
        },
      });
      const agent = (
        await pilote.app.inject({ method: 'POST', url: '/api/agents', payload: { definitionId: def.json().id, tache: 't' } })
      ).json() as Agent;
      let d: DetailAgent | undefined;
      for (let i = 0; i < 100; i++) {
        d = (await pilote.app.inject({ method: 'GET', url: `/api/agents/${agent.id}` })).json() as DetailAgent;
        if (d.agent.statut === 'erreur') break;
        await new Promise((r) => setTimeout(r, 50));
      }
      expect(d?.agent.statut).toBe('erreur');
      expect(d?.agent.messageErreur).toBe(`Ollama injoignable à ${url}. Vérifiez qu'Ollama est démarré.`);
      expect(d?.elements.at(-1)).toMatchObject({ type: 'erreur', message: expect.stringContaining('Ollama injoignable') });
    } finally {
      await pilote.app.close();
    }
  });

  it('US7-AC4 : Ollama qui tombe pendant un tour donne aussi « Ollama injoignable »', () => {
    expect(messageErreurLisible(new Error('connect ECONNREFUSED 127.0.0.1:11434'), 'http://localhost:11434')).toBe(
      "Ollama injoignable à http://localhost:11434. Vérifiez qu'Ollama est démarré.",
    );
    expect(messageErreurLisible(new Error('401 invalid x-api-key sk-ant-abc123'), undefined)).not.toContain('sk-ant-abc123');
    // Une erreur qui parle de connexion sans que l'adresse soit injoignable reste une erreur générique.
    expect(messageErreurLisible(new Error('socket disconnected during inference'), 'http://localhost:11434')).toBe(
      "L'agent s'est arrêté sur une erreur : socket disconnected during inference",
    );
  });

  it('US7-AC5 : le fournisseur et le nom du modèle sont donnés au tableau de bord et à la vue', async () => {
    banc = await creerBanc({ avecClaude: true });
    const agent = (await lancerSur('claude', 'claude-haiku-5-5')).json() as Agent;
    const liste = (await banc.app.inject({ method: 'GET', url: '/api/agents' })).json() as AgentResume[];
    expect(liste[0]!.modele).toEqual({ fournisseur: 'claude', nom: 'claude-haiku-5-5' });
    expect(agent.parametres.modele).toEqual({ fournisseur: 'claude', nom: 'claude-haiku-5-5' });
  });

  it('la clé d’API n’apparaît dans aucune réponse ni aucun événement', async () => {
    banc = await creerBanc({ avecClaude: true });
    const ws = await connecterWs(banc);
    await ws.attendre(1);
    const agent = (await lancerSur('claude', 'claude-sonnet-5-5')).json() as Agent;
    banc.moteur.derniere.finTour(0.01);
    const reponses = [
      await banc.app.inject({ method: 'GET', url: '/api/modeles' }),
      await banc.app.inject({ method: 'GET', url: '/api/agents' }),
      await banc.app.inject({ method: 'GET', url: `/api/agents/${agent.id}` }),
      await banc.app.inject({ method: 'GET', url: '/api/definitions' }),
    ];
    await new Promise((r) => setTimeout(r, 50));
    const tout = reponses.map((r) => r.body).join('\n') + JSON.stringify(ws.recus);
    expect(tout).not.toContain('sk-ant-cle-de-test');
    ws.fermer();
  });

  it('une erreur du modèle qui contiendrait une clé est enregistrée clé masquée', async () => {
    banc = await creerBanc({ avecClaude: true });
    const agent = (await lancerSur('claude', 'claude-sonnet-5-5')).json() as Agent;
    banc.moteur.derniere.erreur('401 invalid x-api-key sk-ant-cle-de-test');
    const d = (await banc.app.inject({ method: 'GET', url: `/api/agents/${agent.id}` })).json() as DetailAgent;
    expect(d.agent.messageErreur).toBe('401 invalid x-api-key [clé masquée]');
    expect(JSON.stringify(d)).not.toContain('sk-ant-cle-de-test');
  });
});
