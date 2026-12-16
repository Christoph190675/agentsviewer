import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import type { ContenuElement, ElementConversation } from '@pilote/shared';
import { AgentsStore, type AgentOuvert } from '../services/agents.store';
import { agentComplet } from '../testing/fabriques';
import { VueAgent } from './vue-agent';

const el = (seq: number, contenu: ContenuElement, horodatage = '2026-12-16T10:00:00.000Z'): ElementConversation =>
  ({ ...contenu, agentId: 'a1', seq, horodatage }) as ElementConversation;

describe('VueAgent', () => {
  let ouvert: ReturnType<typeof signal<AgentOuvert | null>>;

  const afficher = async (elements: ElementConversation[], statut = agentComplet('a1').statut) => {
    ouvert.set({ agent: { ...agentComplet('a1'), statut }, elements });
    const f = TestBed.createComponent(VueAgent);
    f.componentRef.setInput('id', 'a1');
    await f.whenStable();
    f.detectChanges();
    return f;
  };
  const texte = (f: { nativeElement: HTMLElement }) => f.nativeElement.textContent ?? '';

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-16T10:12:30.000Z'));
    ouvert = signal<AgentOuvert | null>(null);
    TestBed.configureTestingModule({
      imports: [VueAgent],
      providers: [
        {
          provide: AgentsStore,
          useValue: { ouvert, erreurChargement: signal(null), ouvrir: vi.fn(async () => undefined), fermer: vi.fn() },
        },
      ],
    });
  });
  afterEach(() => vi.useRealTimers());

  it('US1-AC1 : affiche la tâche comme premier message, le statut et le modèle', async () => {
    const f = await afficher([el(1, { type: 'message_utilisateur', texte: 'Résume le dossier' })]);
    expect(f.nativeElement.querySelector('.bulle.utilisateur')?.textContent).toContain('Résume le dossier');
    expect(texte(f)).toContain('en cours');
    expect(texte(f)).toContain('Local · qwen3-8b-16k');
  });

  it('US1-AC2 : un message de l’agent ajouté au store apparaît sans action', async () => {
    const f = await afficher([el(1, { type: 'message_utilisateur', texte: 't' })]);
    ouvert.update((o) => o && { ...o, elements: [...o.elements, el(2, { type: 'message_agent', texte: 'Je commence.' })] });
    f.detectChanges();
    expect(f.nativeElement.querySelector('.bulle.agent')?.textContent).toContain('Je commence.');
  });

  it('US1-AC3 : appel d’outil avec ses paramètres, résultat long replié puis déplié', async () => {
    const long = Array.from({ length: 40 }, (_, i) => `ligne ${i}`).join('\n');
    const f = await afficher([
      el(1, { type: 'appel_outil', toolUseId: 'u1', outil: 'Read', parametres: { file_path: 'a.txt' } }),
      el(2, { type: 'resultat_outil', toolUseId: 'u1', texte: long, estErreur: false, tronque: false }),
    ]);
    expect(texte(f)).toContain('Read');
    expect(texte(f)).toContain('"file_path": "a.txt"');
    expect(texte(f)).not.toContain('ligne 39');
    const bouton = [...f.nativeElement.querySelectorAll('button')].find((b) => b.textContent?.includes('Déplier'))!;
    bouton.click();
    f.detectChanges();
    expect(texte(f)).toContain('ligne 39');
  });

  it('US1-AC4 : indique que l’agent travaille, depuis quand, et sa dernière activité', async () => {
    const f = await afficher([
      el(1, { type: 'message_utilisateur', texte: 't' }, '2026-12-16T10:00:00.000Z'),
      el(2, { type: 'message_agent', texte: 'a' }, '2026-12-16T10:02:30.000Z'),
    ]);
    expect(texte(f)).toContain("L'agent travaille");
    expect(texte(f)).toContain('tour en cours depuis 12 min 30 s');
    expect(texte(f)).toContain('dernière activité il y a 10 min 00 s');
    expect(f.nativeElement.querySelector('[role="alert"]')).toBeNull();
  });

  it('US1-AC6 : fin de tour avec étapes, durée, coût et limite atteinte', async () => {
    const f = await afficher(
      [el(1, { type: 'fin_tour', nbEtapes: 3, dureeMs: 95_000, coutUsd: 0.0123, limiteAtteinte: true })],
      'attente_reponse',
    );
    const fin = f.nativeElement.querySelector('.fin-tour')?.textContent ?? '';
    expect(fin).toContain('3 étapes');
    expect(fin).toContain('1 min 35 s');
    expect(fin).toContain('0.0123 $');
    expect(fin).toContain("limite d'étapes atteinte");
    expect(texte(f)).not.toContain("L'agent travaille");
  });
});
