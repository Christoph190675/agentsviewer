import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import type { Definition } from '@pilote/shared';
import { ApiService, ErreurServeur } from '../services/api.service';
import { Lancement } from './lancement';

const definition: Definition = {
  id: 'd1',
  nom: 'Résumeur',
  promptSysteme: 'p',
  outils: [],
  dossierTravail: 'C:\\x',
  modele: { fournisseur: 'ollama', nom: 'qwen3-8b-16k' },
  maxEtapesParTour: null,
  creeLe: '',
  modifieLe: '',
};

describe('Lancement', () => {
  let lancerAgent: ReturnType<typeof vi.fn>;

  const creer = async () => {
    const f = TestBed.createComponent(Lancement);
    await f.whenStable();
    f.detectChanges();
    await f.whenStable();
    return f;
  };

  beforeEach(() => {
    lancerAgent = vi.fn(async () => ({ id: 'a1' }));
    TestBed.configureTestingModule({
      imports: [Lancement],
      providers: [
        provideRouter([]),
        { provide: ApiService, useValue: { listerDefinitions: async () => [definition], listerOutils: async () => [], listerModeles: async () => [], lancerAgent } },
      ],
    });
  });

  it('US1-AC1 : choisir la définition, saisir la tâche et lancer ouvre la vue de l’agent', async () => {
    const naviguer = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const f = await creer();
    const textarea = f.nativeElement.querySelector('textarea') as HTMLTextAreaElement;
    textarea.value = 'Résume le dossier';
    textarea.dispatchEvent(new Event('input'));
    f.detectChanges();
    await f.whenStable();
    (f.nativeElement.querySelector('button[type="submit"]') as HTMLButtonElement).click();
    await f.whenStable();
    expect(lancerAgent).toHaveBeenCalledWith({ definitionId: 'd1', tache: 'Résume le dossier' });
    expect(naviguer).toHaveBeenCalledWith(['/agents', 'a1']);
  });

  it('US1-AC1 : un refus du serveur est affiché', async () => {
    lancerAgent.mockRejectedValue(
      new ErreurServeur({ code: 'dossier_introuvable', message: 'Le dossier de travail n’existe plus.' }, 422),
    );
    const f = await creer();
    const textarea = f.nativeElement.querySelector('textarea') as HTMLTextAreaElement;
    textarea.value = 't';
    textarea.dispatchEvent(new Event('input'));
    f.detectChanges();
    await f.whenStable();
    (f.nativeElement.querySelector('button[type="submit"]') as HTMLButtonElement).click();
    await f.whenStable();
    f.detectChanges();
    expect(f.nativeElement.querySelector('[role="alert"]')?.textContent).toContain('n’existe plus');
  });
});
