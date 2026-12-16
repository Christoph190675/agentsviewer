// US4 — Converser avec un agent (T046).

import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Agent, DetailAgent, ErreurApi } from '@pilote/shared';
import { creerBanc, type Banc } from '../support/banc.js';

describe('US4 — Converser avec un agent', () => {
  let banc: Banc;
  afterEach(async () => {
    await banc.fermer();
  });

  const lancer = async (tache = 't') => {
    const d = await banc.creerDefinition();
    const r = await banc.app.inject({ method: 'POST', url: '/api/agents', payload: { definitionId: d.id, tache } });
    return r.json() as Agent;
  };
  const detail = async (id: string) =>
    (await banc.app.inject({ method: 'GET', url: `/api/agents/${id}` })).json() as DetailAgent;
  const envoyer = (id: string, texte: string) =>
    banc.app.inject({ method: 'POST', url: `/api/agents/${id}/messages`, payload: { texte } });
  const terminer = (id: string) => banc.app.inject({ method: 'POST', url: `/api/agents/${id}/terminer` });

  it('US4-AC1 : après son tour, l’agent attend une réponse', async () => {
    banc = await creerBanc();
    const agent = await lancer();
    banc.moteur.derniere.message('Voici le résumé.');
    banc.moteur.derniere.finTour();
    expect((await detail(agent.id)).agent.statut).toBe('attente_reponse');
  });

  it('US4-AC2 : un message relance un tour dans la même conversation', async () => {
    banc = await creerBanc();
    const agent = await lancer('Résume');
    const session = banc.moteur.derniere;
    session.finTour();
    banc.horloge.avancer(60_000);
    expect((await envoyer(agent.id, '  Plus court, stp  ')).statusCode).toBe(202);
    const d = await detail(agent.id);
    expect(d.agent).toMatchObject({ statut: 'en_cours', debutTourLe: '2026-12-16T10:01:00.000Z' });
    expect(d.elements.at(-1)).toMatchObject({ type: 'message_utilisateur', texte: 'Plus court, stp' });
    // Même session du moteur : le contexte de la conversation est conservé.
    expect(banc.moteur.sessions).toHaveLength(1);
    expect(session.messagesPousses).toEqual(['Plus court, stp']);
    session.message('Version courte.');
    session.finTour();
    expect((await detail(agent.id)).agent).toMatchObject({ statut: 'attente_reponse', nbTours: 2 });
  });

  it('US4-AC2 : si la place locale est prise, le message attend en file puis démarre seul', async () => {
    banc = await creerBanc({ maxAgentsLocaux: 1 });
    const premier = await lancer('premier');
    const sessionPremier = banc.moteur.derniere;
    sessionPremier.finTour();
    const second = await lancer('second');
    const sessionSecond = banc.moteur.derniere;
    await envoyer(premier.id, 'encore');
    expect((await detail(premier.id)).agent).toMatchObject({ statut: 'en_file', rangFile: 1 });
    expect(sessionPremier.messagesPousses).toEqual([]);
    sessionSecond.finTour();
    expect((await detail(premier.id)).agent).toMatchObject({ statut: 'en_cours', rangFile: null });
    expect(sessionPremier.messagesPousses).toEqual(['encore']);
    expect((await detail(second.id)).agent.statut).toBe('attente_reponse');
  });

  it('US4-AC3 : « Terminer » passe l’agent « terminé » ; il ne reçoit plus de message', async () => {
    banc = await creerBanc();
    const agent = await lancer();
    const session = banc.moteur.derniere;
    session.finTour();
    banc.horloge.avancer(5_000);
    expect((await terminer(agent.id)).statusCode).toBe(202);
    expect(session.terminee).toBe(true);
    expect((await detail(agent.id)).agent).toMatchObject({ statut: 'termine', finiLe: '2026-12-16T10:00:05.000Z' });
    const r = await envoyer(agent.id, 'encore');
    expect(r.statusCode).toBe(409);
    expect((r.json() as ErreurApi).code).toBe('transition_invalide');
  });

  it('US4-AC3 : une place locale libérée par « Terminer » ne bloque pas la file', async () => {
    banc = await creerBanc({ maxAgentsLocaux: 1 });
    const a = await lancer('a');
    banc.moteur.derniere.finTour();
    await terminer(a.id);
    const b = await lancer('b');
    expect(b.statut).toBe('en_cours');
  });

  it('US4-AC4 : envoyer un message est refusé en cours, en file et en attente d’une permission', async () => {
    banc = await creerBanc({ maxAgentsLocaux: 1 });
    const enCours = await lancer('a');
    const sessionEnCours = banc.moteur.derniere;
    const enFile = await lancer('b');
    expect((await envoyer(enCours.id, 'x')).statusCode).toBe(409);
    expect((await envoyer(enFile.id, 'x')).statusCode).toBe(409);
    void sessionEnCours.appelerOutil('Write', { file_path: join(banc.dossier, 'x.md'), content: 'x' });
    expect((await detail(enCours.id)).agent.statut).toBe('attente_permission');
    expect((await envoyer(enCours.id, 'x')).statusCode).toBe(409);
    expect((await terminer(enCours.id)).statusCode).toBe(409);
  });

  it('message vide → 400', async () => {
    banc = await creerBanc();
    const agent = await lancer();
    banc.moteur.derniere.finTour();
    expect((await envoyer(agent.id, '   ')).statusCode).toBe(400);
  });
});
