import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import type { ContenuElement, ElementConversation } from '@pilote/shared';
import { AgentsStore, type AgentOuvert } from '../services/agents.store';
import { ApiService } from '../services/api.service';
import { provideRouter } from '@angular/router';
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
        provideRouter([]),
        { provide: ApiService, useValue: { deciderPermission: vi.fn(async () => ({ ignoree: false })) } },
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

  it('FR-009 : la durée du tour part de son démarrage effectif, sans l’attente en file', async () => {
    // Message envoyé à 10:00:00, tour démarré à 10:10:00 après 10 min en file d'attente.
    ouvert.set({
      agent: { ...agentComplet('a1'), debutTourLe: '2026-12-16T10:10:00.000Z' },
      elements: [el(1, { type: 'message_utilisateur', texte: 't' }, '2026-12-16T10:00:00.000Z')],
    });
    const f = TestBed.createComponent(VueAgent);
    f.componentRef.setInput('id', 'a1');
    await f.whenStable();
    f.detectChanges();
    expect(texte(f)).toContain('tour en cours depuis 2 min 30 s');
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

  it('US3-AC1 : une demande en attente affiche la carte de permission', async () => {
    const f = await afficher(
      [el(1, { type: 'demande_permission', demandeId: 'd1', toolUseId: 'u1', outil: 'Write', parametres: { file_path: 'x.md' } })],
      'attente_permission',
    );
    expect(f.nativeElement.querySelector('app-demande-permission')).not.toBeNull();
    expect(texte(f)).toContain("en attente d'une permission");
  });

  it('US3-AC2 / FR-021 : la décision (prise ici ou dans un autre onglet) fait disparaître la carte', async () => {
    const f = await afficher(
      [el(1, { type: 'demande_permission', demandeId: 'd1', toolUseId: 'u1', outil: 'Write', parametres: {} })],
      'attente_permission',
    );
    ouvert.update(
      (o) =>
        o && {
          agent: { ...o.agent, statut: 'en_cours' },
          elements: [...o.elements, el(2, { type: 'decision_permission', demandeId: 'd1', decision: 'refusee', motif: 'non', origine: 'utilisateur' })],
        },
    );
    f.detectChanges();
    expect(f.nativeElement.querySelector('app-demande-permission')).toBeNull();
    expect(f.nativeElement.querySelector('.decision')?.textContent).toContain('Refusé');
    expect(f.nativeElement.querySelector('.decision')?.textContent).toContain('motif : non');
  });

  it('US3-AC8 : un refus automatique hors du dossier est visible avec la raison', async () => {
    const f = await afficher([
      el(1, { type: 'refus_automatique', toolUseId: 'u1', outil: 'Read', raison: 'hors_dossier', chemin: 'C:/Windows/win.ini' }),
    ]);
    expect(f.nativeElement.querySelector('.refus')?.textContent).toContain('hors du dossier de travail');
  });

  it('US5-AC1 : la conversation d’un agent arrêté reste consultable, avec l’outil interrompu', async () => {
    const f = await afficher(
      [
        el(1, { type: 'message_utilisateur', texte: 'Résume' }),
        el(2, { type: 'arret', outilEnCours: 'Read' }),
      ],
      'arrete',
    );
    expect(f.nativeElement.querySelector('.bulle.utilisateur')?.textContent).toContain('Résume');
    expect(f.nativeElement.querySelector('.arret')?.textContent).toContain("L'outil Read était en cours d'exécution");
  });

  it('US5-AC3 : agent fini → ni « Arrêter » ni zone de saisie', async () => {
    const f = await afficher([el(1, { type: 'message_utilisateur', texte: 't' })], 'termine');
    const boutons = [...f.nativeElement.querySelectorAll('button')].map((b) => b.textContent?.trim());
    expect(boutons).not.toContain('Arrêter');
    expect(boutons).not.toContain('Envoyer');
    expect(f.nativeElement.querySelector('textarea')).toBeNull();
  });

  it('US5-AC1 : un agent actif propose « Arrêter »', async () => {
    const f = await afficher([el(1, { type: 'message_utilisateur', texte: 't' })], 'en_cours');
    const boutons = [...f.nativeElement.querySelectorAll('button')].map((b) => b.textContent?.trim());
    expect(boutons).toContain('Arrêter');
  });

  it('US8-AC1 / US8-AC2 : agent interrompu → conversation lisible, aucune action sauf « Supprimer »', async () => {
    const f = await afficher([el(1, { type: 'message_utilisateur', texte: 'Résume' })], 'interrompu');
    expect(texte(f)).toContain('interrompu par un redémarrage du serveur');
    expect(f.nativeElement.querySelector('.bulle.utilisateur')?.textContent).toContain('Résume');
    const boutons = [...f.nativeElement.querySelectorAll('button')].map((b) => b.textContent?.trim());
    expect(boutons).toEqual(['Supprimer']);
    expect(f.nativeElement.querySelector('textarea')).toBeNull();
  });
});
