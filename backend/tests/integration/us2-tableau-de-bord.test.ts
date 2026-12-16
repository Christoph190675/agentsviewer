// US2 — Tableau de bord et file d'attente des agents locaux (T033).

import { afterEach, describe, expect, it } from 'vitest';
import type { Agent, AgentResume } from '@pilote/shared';
import { connecterWs, creerBanc, type Banc } from '../support/banc.js';

describe('US2 — Tableau de bord et file d’attente', () => {
  let banc: Banc;
  afterEach(async () => {
    await banc.fermer();
  });

  const lancer = async (tache = 'Résume les fichiers du dossier', fournisseur: 'ollama' | 'claude' = 'ollama') => {
    const def = await banc.creerDefinition({
      modele: fournisseur === 'ollama' ? { fournisseur, nom: 'qwen3-8b-16k' } : { fournisseur, nom: 'claude-sonnet-5-5' },
    });
    const r = await banc.app.inject({ method: 'POST', url: '/api/agents', payload: { definitionId: def.id, tache } });
    expect(r.statusCode).toBe(201);
    return r.json() as Agent;
  };
  const liste = async () => (await banc.app.inject({ method: 'GET', url: '/api/agents' })).json() as AgentResume[];
  const resumeDe = async (id: string) => (await liste()).find((a) => a.id === id)!;

  it('US2-AC1 : liste du plus récent au plus ancien, avec nom, début de tâche (120 caractères), statut et modèle', async () => {
    banc = await creerBanc({ maxAgentsLocaux: 3 });
    const a = await lancer('première');
    banc.horloge.avancer(1000);
    const b = await lancer('x'.repeat(300));
    const l = await liste();
    expect(l.map((r) => r.id)).toEqual([b.id, a.id]);
    expect(l[0]).toMatchObject({
      nomDefinition: b.nomDefinition,
      statut: 'en_cours',
      modele: { fournisseur: 'ollama', nom: 'qwen3-8b-16k' },
      lanceLe: '2026-12-16T10:00:01.000Z',
      finiLe: null,
    });
    expect(l[0]!.debutTache).toHaveLength(120);
    expect(l[0]!.debutTache.endsWith('…')).toBe(true);
    expect(l[1]!.debutTache).toBe('première');
  });

  it('US2-AC2 : un changement de statut est diffusé à tous les clients', async () => {
    banc = await creerBanc();
    const ws = await connecterWs(banc);
    await ws.attendre(1);
    const agent = await lancer();
    banc.moteur.derniere.finTour();
    await ws.attendre(4);
    for (let i = 0; i < 50 && !ws.recus.some((e) => e.type === 'agent_mis_a_jour' && e.agent.statut === 'attente_reponse'); i++)
      await new Promise((r) => setTimeout(r, 10));
    expect(ws.recus).toContainEqual({
      type: 'agent_mis_a_jour',
      agent: expect.objectContaining({ id: agent.id, statut: 'attente_reponse', attendUtilisateur: true }),
    });
    ws.fermer();
  });

  it('US2-AC3 : un agent qui attend une réponse est signalé comme attendant l’utilisateur', async () => {
    banc = await creerBanc();
    const agent = await lancer();
    expect((await resumeDe(agent.id)).attendUtilisateur).toBe(false);
    banc.moteur.derniere.finTour();
    expect(await resumeDe(agent.id)).toMatchObject({ statut: 'attente_reponse', attendUtilisateur: true });
  });

  it('US2-AC4 : la date de fin est posée quand l’agent passe dans un statut définitif', async () => {
    banc = await creerBanc();
    const agent = await lancer();
    banc.horloge.avancer(90_000);
    banc.moteur.derniere.erreur('Ollama injoignable');
    expect(await resumeDe(agent.id)).toMatchObject({ statut: 'erreur', finiLe: '2026-12-16T10:01:30.000Z' });
  });

  it('US2-AC7 : avec une limite de 1, un second agent local attend en file avec son rang', async () => {
    banc = await creerBanc({ maxAgentsLocaux: 1 });
    await lancer('premier');
    const second = await lancer('second');
    const troisieme = await lancer('troisième');
    expect(second).toMatchObject({ statut: 'en_file', rangFile: 1 });
    expect(await resumeDe(troisieme.id)).toMatchObject({ statut: 'en_file', rangFile: 2 });
    expect(banc.moteur.sessions).toHaveLength(1); // le modèle n'est pas sollicité pour les agents en file
  });

  it('US2-AC7 : les agents sur Claude ne passent pas par la file', async () => {
    banc = await creerBanc({ maxAgentsLocaux: 1, avecClaude: true });
    await lancer('local');
    const distant = await lancer('distant', 'claude');
    expect(distant).toMatchObject({ statut: 'en_cours', rangFile: null });
  });

  it('US2-AC8 : fin de tour → le premier de la file démarre seul et les rangs avancent', async () => {
    banc = await creerBanc({ maxAgentsLocaux: 1 });
    const ws = await connecterWs(banc);
    await ws.attendre(1);
    await lancer('premier');
    const second = await lancer('second');
    const troisieme = await lancer('troisième');
    banc.moteur.sessions[0]!.finTour();
    expect(await resumeDe(second.id)).toMatchObject({ statut: 'en_cours', rangFile: null });
    expect(await resumeDe(troisieme.id)).toMatchObject({ statut: 'en_file', rangFile: 1 });
    expect(banc.moteur.sessions).toHaveLength(2);
    expect(banc.moteur.derniere.options.tache).toBe('second');
    for (let i = 0; i < 50 && !ws.recus.some((e) => e.type === 'agent_mis_a_jour' && e.agent.id === troisieme.id && e.agent.rangFile === 1); i++)
      await new Promise((r) => setTimeout(r, 10));
    expect(ws.recus).toContainEqual({
      type: 'agent_mis_a_jour',
      agent: expect.objectContaining({ id: troisieme.id, statut: 'en_file', rangFile: 1 }),
    });
    ws.fermer();
  });

  it('US2-AC8 : une erreur de l’agent qui occupe la place libère aussi la file', async () => {
    banc = await creerBanc({ maxAgentsLocaux: 1 });
    await lancer('premier');
    const second = await lancer('second');
    banc.moteur.sessions[0]!.erreur('panne');
    expect(await resumeDe(second.id)).toMatchObject({ statut: 'en_cours', rangFile: null });
  });

  it('US2-AC8 : la limite est configurable (2 agents locaux en même temps)', async () => {
    banc = await creerBanc({ maxAgentsLocaux: 2 });
    await lancer('a');
    const b = await lancer('b');
    const c = await lancer('c');
    expect(b.statut).toBe('en_cours');
    expect(c).toMatchObject({ statut: 'en_file', rangFile: 1 });
  });
});
