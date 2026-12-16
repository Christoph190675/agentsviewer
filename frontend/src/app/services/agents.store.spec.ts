import { TestBed } from '@angular/core/testing';
import type { DetailAgent } from '@pilote/shared';
import { agentComplet, element, resume } from '../testing/fabriques';
import { AgentsStore } from './agents.store';
import { ApiService } from './api.service';
import { EvenementsService } from './evenements.service';
import { Subject } from 'rxjs';

describe('AgentsStore', () => {
  let flux: Subject<never>;
  let detail: ReturnType<typeof vi.fn>;
  let store: AgentsStore;

  beforeEach(() => {
    flux = new Subject();
    detail = vi.fn(
      async (id: string): Promise<DetailAgent> => ({
        agent: agentComplet(id),
        elements: [element(id, 1)],
        demandeEnAttente: null,
      }),
    );
    TestBed.configureTestingModule({
      providers: [
        { provide: ApiService, useValue: { detailAgent: detail } },
        { provide: EvenementsService, useValue: { evenements: flux, demarrer: () => undefined } },
      ],
    });
    store = TestBed.inject(AgentsStore);
  });

  it('remplace la liste à chaque instantané et suit les créations / mises à jour', () => {
    store.appliquer({ type: 'instantane', agents: [resume('a1')] });
    store.appliquer({ type: 'agent_cree', agent: resume('a2') });
    store.appliquer({ type: 'agent_mis_a_jour', agent: resume('a1', 'attente_reponse') });
    expect(store.agents().map((a) => [a.id, a.statut])).toEqual([
      ['a2', 'en_cours'],
      ['a1', 'attente_reponse'],
    ]);
  });

  it('US1-AC2 / US1-AC5 : ajoute les éléments dans l’ordre, ignore les doublons, recharge sur un trou', async () => {
    await store.ouvrir('a1');
    store.appliquer({ type: 'element_ajoute', agentId: 'a1', element: element('a1', 2) });
    store.appliquer({ type: 'element_ajoute', agentId: 'a1', element: element('a1', 2) });
    store.appliquer({ type: 'element_ajoute', agentId: 'autre', element: element('autre', 9) });
    expect(store.ouvert()?.elements.map((e) => e.seq)).toEqual([1, 2]);
    expect(detail).toHaveBeenCalledTimes(1);
    store.appliquer({ type: 'element_ajoute', agentId: 'a1', element: element('a1', 5) });
    expect(detail).toHaveBeenCalledTimes(2);
  });

  it('met à jour le statut de l’agent ouvert', async () => {
    await store.ouvrir('a1');
    store.appliquer({ type: 'agent_mis_a_jour', agent: { ...resume('a1', 'erreur'), finiLe: '2026-12-16T10:05:00.000Z' } });
    expect(store.ouvert()?.agent).toMatchObject({ statut: 'erreur', finiLe: '2026-12-16T10:05:00.000Z' });
  });

  it('US8-AC3 : un agent supprimé disparaît de la liste et de la vue ouverte', async () => {
    store.appliquer({ type: 'instantane', agents: [resume('a1'), resume('a2')] });
    await store.ouvrir('a1');
    store.appliquer({ type: 'agent_supprime', agentId: 'a1' });
    expect(store.agents().map((a) => a.id)).toEqual(['a2']);
    expect(store.ouvert()).toBeNull();
    expect(store.erreurChargement()).toBe('Cet agent a été supprimé.');
  });

  it('FR-009 : le début effectif du tour de l’agent ouvert suit les mises à jour', async () => {
    store.appliquer({ type: 'instantane', agents: [resume('a1')] });
    await store.ouvrir('a1');
    store.appliquer({ type: 'agent_mis_a_jour', agent: { ...resume('a1'), debutTourLe: '2026-12-16T10:10:00.000Z' } });
    expect(store.ouvert()?.agent.debutTourLe).toBe('2026-12-16T10:10:00.000Z');
  });
});
