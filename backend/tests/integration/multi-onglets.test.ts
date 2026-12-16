// Cas limites « plusieurs onglets » et « reconnexion » (T071, FR-011, FR-021).

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { join } from 'node:path';
import type { Agent, DetailAgent, Evenement } from '@pilote/shared';
import { connecterWs, creerBanc, type Banc } from '../support/banc.js';

describe('Plusieurs onglets et reconnexion', () => {
  let banc: Banc;
  beforeEach(async () => {
    banc = await creerBanc();
  });
  afterEach(async () => {
    await banc.fermer();
  });

  const lancer = async () => {
    const def = await banc.creerDefinition();
    return (await banc.app.inject({ method: 'POST', url: '/api/agents', payload: { definitionId: def.id, tache: 't' } })).json() as Agent;
  };
  const attendreQue = async (condition: () => boolean) => {
    for (let i = 0; i < 200 && !condition(); i++) await new Promise((r) => setTimeout(r, 10));
  };
  const sansInstantane = (e: Evenement[]) => e.filter((x) => x.type !== 'instantane');

  it('deux onglets reçoivent les mêmes événements, dans le même ordre', async () => {
    const a = await connecterWs(banc);
    const b = await connecterWs(banc);
    await a.attendre(1);
    await b.attendre(1);
    await lancer();
    banc.moteur.derniere.message('Bonjour');
    banc.moteur.derniere.finTour();
    await attendreQue(() => a.recus.length === b.recus.length && a.recus.length > 5);
    expect(sansInstantane(a.recus).length).toBeGreaterThan(4);
    expect(sansInstantane(b.recus)).toEqual(sansInstantane(a.recus));
    a.fermer();
    b.fermer();
  });

  it('une décision prise dans un onglet est vue par l’autre (FR-021)', async () => {
    const a = await connecterWs(banc);
    const b = await connecterWs(banc);
    await a.attendre(1);
    await b.attendre(1);
    const agent = await lancer();
    void banc.moteur.derniere.appelerOutil('Write', { file_path: join(banc.dossier, 'x.md'), content: 'x' });
    const { demandeEnAttente } = (await banc.app.inject({ method: 'GET', url: `/api/agents/${agent.id}` })).json() as DetailAgent;
    await banc.app.inject({
      method: 'POST',
      url: `/api/agents/${agent.id}/permissions/${demandeEnAttente!.id}`,
      payload: { decision: 'autoriser_une_fois' },
    });
    const decision = (e: Evenement) => e.type === 'element_ajoute' && e.element.type === 'decision_permission';
    await attendreQue(() => b.recus.some(decision));
    expect(b.recus.some(decision)).toBe(true);
    a.fermer();
    b.fermer();
  });

  it('après une coupure, la reconnexion donne un instantané à jour et la conversation complète', async () => {
    const a = await connecterWs(banc);
    await a.attendre(1);
    const agent = await lancer();
    a.fermer(); // coupure
    banc.moteur.derniere.message('Pendant la coupure');
    banc.moteur.derniere.finTour();
    const b = await connecterWs(banc); // reconnexion
    await b.attendre(1);
    const instantane = b.recus[0];
    expect(instantane).toMatchObject({ type: 'instantane', agents: [{ id: agent.id, statut: 'attente_reponse' }] });
    // Resynchronisation de la vue ouverte : la conversation complète par REST, sans trou de seq.
    const { elements } = (await banc.app.inject({ method: 'GET', url: `/api/agents/${agent.id}` })).json() as DetailAgent;
    expect(elements.map((e) => e.seq)).toEqual(elements.map((_, i) => i + 1));
    expect(elements.some((e) => e.type === 'message_agent' && e.texte === 'Pendant la coupure')).toBe(true);
    b.fermer();
  });

  it('un client qui se déconnecte ne reçoit plus rien et ne gêne pas les autres', async () => {
    const a = await connecterWs(banc);
    const b = await connecterWs(banc);
    await a.attendre(1);
    await b.attendre(1);
    a.fermer();
    await new Promise((r) => setTimeout(r, 50));
    const avant = a.recus.length;
    await lancer();
    await b.attendre(3);
    expect(a.recus.length).toBe(avant);
    b.fermer();
  });
});
