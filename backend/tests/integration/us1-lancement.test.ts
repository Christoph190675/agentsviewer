// US1 — Lancer un agent et suivre son travail en temps réel (T021).

import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Agent, DetailAgent, ErreurApi } from '@pilote/shared';
import { connecterWs, creerBanc, type Banc } from '../support/banc.js';

describe('US1 — Lancer un agent et suivre son travail', () => {
  let banc: Banc;
  beforeEach(async () => {
    banc = await creerBanc();
  });
  afterEach(async () => {
    await banc.fermer();
  });

  const lancer = async (tache = 'Résume les fichiers du dossier', maxEtapesParTour: number | null = null) => {
    const def = await banc.creerDefinition({ maxEtapesParTour });
    const r = await banc.app.inject({ method: 'POST', url: '/api/agents', payload: { definitionId: def.id, tache } });
    expect(r.statusCode).toBe(201);
    return r.json() as Agent;
  };
  const detail = async (id: string) =>
    (await banc.app.inject({ method: 'GET', url: `/api/agents/${id}` })).json() as DetailAgent;

  it('US1-AC1 : lancer un agent le met « en cours » avec la tâche comme premier message', async () => {
    const agent = await lancer();
    expect(agent.statut).toBe('en_cours');
    expect(agent.parametres.maxEtapesParTour).toBe(20);
    const { elements } = await detail(agent.id);
    expect(elements[0]).toMatchObject({ seq: 1, type: 'message_utilisateur', texte: 'Résume les fichiers du dossier' });
    expect(banc.moteur.derniere.options.tache).toBe('Résume les fichiers du dossier');
  });

  it('US1-AC1 : tâche vide, définition inconnue ou dossier disparu → refus sans créer d’agent', async () => {
    const def = await banc.creerDefinition();
    const vide = await banc.app.inject({ method: 'POST', url: '/api/agents', payload: { definitionId: def.id, tache: '  ' } });
    expect(vide.statusCode).toBe(400);
    const inconnue = await banc.app.inject({ method: 'POST', url: '/api/agents', payload: { definitionId: 'x', tache: 't' } });
    expect(inconnue.statusCode).toBe(404);
    rmSync(banc.dossier, { recursive: true, force: true });
    const disparu = await banc.app.inject({ method: 'POST', url: '/api/agents', payload: { definitionId: def.id, tache: 't' } });
    expect(disparu.statusCode).toBe(422);
    expect((disparu.json() as ErreurApi).code).toBe('dossier_introuvable');
    expect(banc.service.lister()).toHaveLength(0);
  });

  it('US1-AC2 : un message de l’agent est diffusé dès qu’il est produit', async () => {
    const ws = await connecterWs(banc);
    await ws.attendre(1); // instantané
    const agent = await lancer();
    banc.moteur.derniere.message('Je commence.');
    await ws.attendre(5); // agent_cree, tâche, message
    expect(ws.recus.at(-1)).toMatchObject({
      type: 'element_ajoute',
      agentId: agent.id,
      element: { type: 'message_agent', texte: 'Je commence.' },
    });
    ws.fermer();
  });

  it('US1-AC3 : appel d’outil (nom, paramètres) puis résultat ; résultat très long tronqué', async () => {
    const agent = await lancer();
    const s = banc.moteur.derniere;
    await s.appelerOutil('Read', { file_path: 'a.txt' }, 'contenu');
    await s.appelerOutil('Read', { file_path: 'b.txt' }, 'x'.repeat(250_000));
    const { elements } = await detail(agent.id);
    expect(elements.slice(1, 3)).toMatchObject([
      { type: 'appel_outil', outil: 'Read', parametres: { file_path: 'a.txt' } },
      { type: 'resultat_outil', texte: 'contenu', estErreur: false, tronque: false },
    ]);
    const long = elements.at(-1);
    expect(long).toMatchObject({ type: 'resultat_outil', tronque: true });
    expect(long && 'texte' in long ? long.texte.length : 0).toBe(200_000);
  });

  it('US1-AC4 : après une longue attente sans message, l’agent reste en cours sans erreur', async () => {
    const agent = await lancer();
    banc.horloge.avancer(15 * 60_000);
    const { agent: a, elements } = await detail(agent.id);
    expect(a.statut).toBe('en_cours');
    expect(a.debutTourLe).toBe(agent.lanceLe);
    expect(a.derniereActiviteLe).toBe(agent.lanceLe);
    expect(elements.some((e) => e.type === 'erreur')).toBe(false);
    banc.horloge.avancer(60_000);
    banc.moteur.derniere.message('Toujours là.');
    expect((await detail(agent.id)).agent.derniereActiviteLe).toBe('2026-12-16T10:16:00.000Z');
  });

  it('US1-AC5 : une interface connectée après coup reçoit l’état complet', async () => {
    const agent = await lancer();
    banc.moteur.derniere.message('Travail fait pendant l’absence.');
    const ws = await connecterWs(banc);
    await ws.attendre(1);
    expect(ws.recus[0]).toMatchObject({ type: 'instantane', agents: [{ id: agent.id, statut: 'en_cours' }] });
    const { elements } = await detail(agent.id);
    expect(elements.map((e) => e.type)).toEqual(['message_utilisateur', 'message_agent']);
    ws.fermer();
  });

  it('US1-AC6 : la fin de tour affiche étapes, durée et coût du tour, et l’agent attend une réponse', async () => {
    const agent = await lancer();
    const s = banc.moteur.derniere;
    s.message('Étape 1');
    await s.appelerOutil('Read', { file_path: 'a.txt' });
    banc.horloge.avancer(95_000);
    s.finTour(null);
    const { agent: a, elements } = await detail(agent.id);
    expect(elements.at(-1)).toEqual(
      expect.objectContaining({ type: 'fin_tour', nbEtapes: 2, dureeMs: 95_000, limiteAtteinte: false }),
    );
    expect(elements.at(-1)).not.toHaveProperty('coutUsd');
    expect(a).toMatchObject({ statut: 'attente_reponse', nbTours: 1, nbEtapes: 2 });
  });

  it('US1-AC6 : pour Claude, le coût du tour est la part du coût cumulé de la session', async () => {
    await banc.fermer();
    banc = await creerBanc({ avecClaude: true });
    const def = await banc.creerDefinition({ modele: { fournisseur: 'claude', nom: 'claude-haiku-5-5' } });
    const r = await banc.app.inject({ method: 'POST', url: '/api/agents', payload: { definitionId: def.id, tache: 't' } });
    const id = (r.json() as Agent).id;
    const s = banc.moteur.derniere;
    s.message('a');
    s.finTour(0.02);
    // Deuxième tour (la reprise par message arrive avec US4 : on remet l'agent en cours directement).
    const agent = banc.depots.agents.trouver(id)!;
    banc.depots.agents.enregistrer({ ...agent, statut: 'en_cours', debutTourLe: agent.lanceLe });
    s.message('b');
    s.finTour(0.05);
    const fins = (await detail(id)).elements.filter((e) => e.type === 'fin_tour');
    expect(fins.map((e) => ('coutUsd' in e ? e.coutUsd : undefined))).toEqual([0.02, expect.closeTo(0.03, 6)]);
  });

  it('cas limite « limite d’étapes » : la N-ième étape va au bout, le tour est interrompu au début de la suivante', async () => {
    const agent = await lancer('t', 3);
    const s = banc.moteur.derniere;
    s.message('1');
    s.message('2');
    // La 3e étape (la dernière permise) exécute son outil.
    expect((await s.appelerOutil('Read', { file_path: join(banc.dossier, 'a.txt') })).execute).toBe(true);
    expect(s.interruptions).toBe(0);
    // La 4e étape commence : le tour est interrompu et son outil n'est pas exécuté.
    const quatrieme = await s.appelerOutil('Read', { file_path: join(banc.dossier, 'b.txt') });
    expect(s.interruptions).toBe(1);
    expect(quatrieme).toEqual({ execute: false, message: "La limite d'étapes du tour est atteinte : l'outil n'est pas exécuté." });
    s.finTour(null); // le résultat qui suit l'interruption
    const { agent: a, elements } = await detail(agent.id);
    expect(elements.at(-1)).toMatchObject({ type: 'fin_tour', nbEtapes: 3, limiteAtteinte: true });
    expect(a.statut).toBe('attente_reponse');
    expect(a.nbEtapes).toBe(3);
  });

  it('cas limite « limite d’étapes » : avec une limite de 1, la première étape exécute son outil', async () => {
    await lancer('t', 1);
    const s = banc.moteur.derniere;
    expect((await s.appelerOutil('Read', { file_path: join(banc.dossier, 'a.txt') })).execute).toBe(true);
    expect(s.interruptions).toBe(0);
  });

  it('une erreur du moteur passe l’agent en « erreur » avec un message lisible, durée figée', async () => {
    const agent = await lancer();
    banc.horloge.avancer(5_000);
    banc.moteur.derniere.erreur('Ollama injoignable à http://localhost:11434.');
    const { agent: a, elements } = await detail(agent.id);
    expect(a).toMatchObject({
      statut: 'erreur',
      messageErreur: 'Ollama injoignable à http://localhost:11434.',
      finiLe: '2026-12-16T10:00:05.000Z',
    });
    expect(elements.filter((e) => e.type === 'erreur')).toHaveLength(1);
  });

  it('un refus automatique est enregistré dans la conversation', async () => {
    const agent = await lancer();
    const issue = await banc.moteur.derniere.appelerOutil('Read', { file_path: 'C:\\Windows\\win.ini' });
    expect(issue.execute).toBe(false);
    const { elements } = await detail(agent.id);
    expect(elements.find((e) => e.type === 'refus_automatique')).toMatchObject({
      outil: 'Read',
      raison: 'hors_dossier',
    });
  });

  it('l’agent n’hérite que de l’environnement du fournisseur, sans clé Anthropic', async () => {
    process.env.ANTHROPIC_API_KEY = 'sk-ant-secret';
    try {
      await lancer();
      const env = banc.moteur.derniere.options.env;
      expect(env.ANTHROPIC_API_KEY).toBe('');
      expect(env.ANTHROPIC_BASE_URL).toBe('http://localhost:11434');
    } finally {
      delete process.env.ANTHROPIC_API_KEY;
    }
  });
});
