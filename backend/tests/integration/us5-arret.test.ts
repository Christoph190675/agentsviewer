// US5 — Arrêter un agent (T050).

import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Agent, DetailAgent, ErreurApi } from '@pilote/shared';
import { creerBanc, type Banc } from '../support/banc.js';

describe('US5 — Arrêter un agent', () => {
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
  const arreter = (id: string) => banc.app.inject({ method: 'POST', url: `/api/agents/${id}/arreter` });

  it('US5-AC1 : un agent en cours est arrêté, sa session coupée et sa conversation conservée', async () => {
    banc = await creerBanc();
    const agent = await lancer('Résume');
    const session = banc.moteur.derniere;
    session.message('Je commence.');
    banc.horloge.avancer(30_000);
    expect((await arreter(agent.id)).statusCode).toBe(202);
    expect(session.arretee).toBe(true);
    const d = await detail(agent.id);
    expect(d.agent).toMatchObject({ statut: 'arrete', finiLe: '2026-12-16T10:00:30.000Z' });
    expect(d.elements.map((e) => e.type)).toEqual(['message_utilisateur', 'message_agent', 'arret']);
    // Un événement tardif du moteur ne modifie plus l'agent.
    session.message('trop tard');
    expect((await detail(agent.id)).elements).toHaveLength(3);
  });

  it('US5-AC1 : arrêter l’agent qui occupe la place locale fait démarrer le suivant', async () => {
    banc = await creerBanc({ maxAgentsLocaux: 1 });
    const premier = await lancer('premier');
    const second = await lancer('second');
    await arreter(premier.id);
    expect((await detail(second.id)).agent.statut).toBe('en_cours');
    expect(banc.moteur.derniere.options.tache).toBe('second');
  });

  it('US5-AC1 : un agent en file est arrêté sans jamais démarrer', async () => {
    banc = await creerBanc({ maxAgentsLocaux: 1 });
    const premier = await lancer('premier');
    const second = await lancer('second');
    const troisieme = await lancer('troisième');
    await arreter(second.id);
    expect((await detail(second.id)).agent).toMatchObject({ statut: 'arrete', rangFile: null });
    expect((await detail(troisieme.id)).agent).toMatchObject({ statut: 'en_file', rangFile: 1 });
    banc.moteur.sessions[0]!.finTour();
    expect((await detail(troisieme.id)).agent.statut).toBe('en_cours');
    expect(banc.moteur.sessions.map((s) => s.options.tache)).toEqual(['premier', 'troisième']);
    expect((await detail(premier.id)).agent.statut).toBe('attente_reponse');
  });

  it('US5-AC1 : un agent en attente d’une réponse peut être arrêté', async () => {
    banc = await creerBanc();
    const agent = await lancer();
    banc.moteur.derniere.finTour();
    expect((await arreter(agent.id)).statusCode).toBe(202);
    expect((await detail(agent.id)).agent.statut).toBe('arrete');
  });

  it('US5-AC2 : arrêter un agent en attente d’une permission refuse la demande ; l’outil ne s’exécute pas', async () => {
    banc = await creerBanc();
    const agent = await lancer();
    const appel = banc.moteur.derniere.appelerOutil('Write', { file_path: join(banc.dossier, 'x.md'), content: 'x' });
    const demande = (await detail(agent.id)).demandeEnAttente!;
    await arreter(agent.id);
    expect((await appel).execute).toBe(false);
    const d = await detail(agent.id);
    expect(d.agent.statut).toBe('arrete');
    expect(d.demandeEnAttente).toBeNull();
    expect(d.elements.slice(-2)).toMatchObject([
      { type: 'decision_permission', demandeId: demande.id, decision: 'refusee', origine: 'arret' },
      { type: 'arret' },
    ]);
    expect(d.elements.some((e) => e.type === 'resultat_outil')).toBe(false);
    // Une décision envoyée ensuite est ignorée (FR-021).
    const tardive = await banc.app.inject({
      method: 'POST',
      url: `/api/agents/${agent.id}/permissions/${demande.id}`,
      payload: { decision: 'autoriser_une_fois' },
    });
    expect(tardive.json()).toEqual({ ignoree: true });
  });

  it('US5-AC3 : arrêter un agent déjà fini est refusé', async () => {
    banc = await creerBanc();
    const agent = await lancer();
    await arreter(agent.id);
    const r = await arreter(agent.id);
    expect(r.statusCode).toBe(409);
    expect((r.json() as ErreurApi).code).toBe('transition_invalide');
    expect((await banc.app.inject({ method: 'POST', url: `/api/agents/${agent.id}/messages`, payload: { texte: 'x' } })).statusCode).toBe(409);
  });

  it('arrêt pendant l’exécution d’un outil : l’élément « arret » indique l’outil concerné', async () => {
    banc = await creerBanc();
    const agent = await lancer();
    banc.moteur.derniere.emettre({ type: 'etape' });
    banc.moteur.derniere.emettre({ type: 'appel_outil', toolUseId: 'u1', outil: 'Read', parametres: { file_path: 'a.txt' } });
    await arreter(agent.id);
    expect((await detail(agent.id)).elements.at(-1)).toMatchObject({ type: 'arret', outilEnCours: 'Read' });
  });
});
