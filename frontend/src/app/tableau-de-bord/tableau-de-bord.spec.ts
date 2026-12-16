import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { signal } from '@angular/core';
import { Router, provideRouter } from '@angular/router';
import type { AgentResume } from '@pilote/shared';
import { AgentsStore } from '../services/agents.store';
import { resume } from '../testing/fabriques';
import { TableauDeBord } from './tableau-de-bord';

describe('TableauDeBord', () => {
  let agents: ReturnType<typeof signal<AgentResume[]>>;

  const afficher = async (liste: AgentResume[]) => {
    agents.set(liste);
    const f = TestBed.createComponent(TableauDeBord);
    await f.whenStable();
    f.detectChanges();
    return f;
  };
  const lignes = (f: ComponentFixture<TableauDeBord>) =>
    [...f.nativeElement.querySelectorAll('tr.ligne')] as HTMLTableRowElement[];
  const cellules = (l: HTMLTableRowElement) => [...l.querySelectorAll('td')].map((c) => c.textContent?.trim());

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(new Date('2026-12-16T10:05:00.000Z'));
    agents = signal<AgentResume[]>([]);
    TestBed.configureTestingModule({
      imports: [TableauDeBord],
      providers: [provideRouter([]), { provide: AgentsStore, useValue: { agents } }],
    });
  });
  afterEach(() => vi.useRealTimers());

  it('US2-AC1 : une ligne par agent avec nom, début de tâche, statut, modèle et durée, dans l’ordre reçu', async () => {
    const f = await afficher([
      { ...resume('b'), nomDefinition: 'Traducteur', debutTache: 'Traduis' },
      resume('a', 'termine'),
    ]);
    expect(lignes(f).map((l) => l.dataset['id'])).toEqual(['b', 'a']);
    expect(cellules(lignes(f)[0]!)).toEqual(['Traducteur', 'Traduis', 'en cours', 'Local · qwen3-8b-16k', '5 min 00 s']);
  });

  it('US2-AC2 : un changement de statut met la ligne à jour sans recharger', async () => {
    const f = await afficher([resume('a')]);
    agents.set([{ ...resume('a', 'erreur'), finiLe: '2026-12-16T10:01:00.000Z' }]);
    f.detectChanges();
    expect(cellules(lignes(f)[0]!)[2]).toBe('erreur');
  });

  it('US2-AC3 : un agent qui attend l’utilisateur est mis en évidence', async () => {
    const f = await afficher([{ ...resume('a', 'attente_reponse'), attendUtilisateur: true }, resume('b')]);
    expect(lignes(f).map((l) => l.classList.contains('attend'))).toEqual([true, false]);
    expect(cellules(lignes(f)[0]!)[2]).toBe("en attente d'une réponse");
  });

  it('US2-AC4 : la durée d’un agent en cours avance, celle d’un agent fini est figée', async () => {
    const f = await afficher([
      resume('a'),
      { ...resume('b', 'termine'), finiLe: '2026-12-16T10:02:00.000Z' },
    ]);
    vi.advanceTimersByTime(30_000);
    f.detectChanges();
    expect(cellules(lignes(f)[0]!)[4]).toBe('5 min 30 s');
    expect(cellules(lignes(f)[1]!)[4]).toBe('2 min 00 s');
  });

  it('US2-AC5 : cliquer sur un agent ouvre sa vue', async () => {
    const naviguer = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const f = await afficher([resume('a1')]);
    lignes(f)[0]!.click();
    expect(naviguer).toHaveBeenCalledWith(['/agents', 'a1']);
  });

  it('US2-AC6 : sans agent, un message invite à lancer un premier agent', async () => {
    const f = await afficher([]);
    expect(f.nativeElement.textContent).toContain("Aucun agent lancé pour l'instant.");
    expect(f.nativeElement.querySelector('a[href="/lancer"]')?.textContent).toContain('Lancer un agent');
  });

  it('US2-AC7 : un agent en file affiche « en file d’attente (rang n) »', async () => {
    const f = await afficher([{ ...resume('a', 'en_file'), rangFile: 2 }]);
    expect(cellules(lignes(f)[0]!)[2]).toBe("en file d'attente (rang 2)");
  });
});
