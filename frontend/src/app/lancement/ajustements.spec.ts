import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import type { Definition } from '@pilote/shared';
import { ApiService, ErreurServeur } from '../services/api.service';
import { copier } from '../definitions/champs-definition';
import { Lancement, calculerAjustements } from './lancement';

const definition: Definition = {
  id: 'd1',
  nom: 'Résumeur',
  promptSysteme: 'p',
  outils: [{ nom: 'Read', mode: 'automatique' }],
  dossierTravail: 'C:\\x',
  modele: { fournisseur: 'ollama', nom: 'qwen3-8b-16k' },
  maxEtapesParTour: null,
  creeLe: '',
  modifieLe: '',
};

describe('Ajustements au lancement', () => {
  it('US6-AC4 : seuls les champs modifiés sont envoyés', () => {
    const v = copier(definition);
    expect(calculerAjustements(definition, v)).toEqual({});
    v.modele.nom = 'qwen3:4b';
    v.maxEtapesParTour = 5;
    expect(calculerAjustements(definition, v)).toEqual({ modele: { fournisseur: 'ollama', nom: 'qwen3:4b' }, maxEtapesParTour: 5 });
  });

  describe('écran de lancement', () => {
    let lancerAgent: ReturnType<typeof vi.fn>;

    const creer = async () => {
      const f = TestBed.createComponent(Lancement);
      await f.whenStable();
      f.detectChanges();
      await f.whenStable();
      f.detectChanges();
      return f;
    };
    const saisir = async (f: Awaited<ReturnType<typeof creer>>, selecteur: string, valeur: string) => {
      const champ = f.nativeElement.querySelector(selecteur) as HTMLInputElement;
      champ.value = valeur;
      champ.dispatchEvent(new Event('input'));
      f.detectChanges();
      await f.whenStable();
      f.detectChanges();
    };

    beforeEach(() => {
      lancerAgent = vi.fn(async () => ({ id: 'a1' }));
      TestBed.configureTestingModule({
        imports: [Lancement],
        providers: [
          provideRouter([]),
          {
            provide: ApiService,
            useValue: {
              listerDefinitions: async () => [definition],
              listerOutils: async () => [{ nom: 'Read', automatiquePossible: true }],
              listerModeles: async () => [
                { fournisseur: 'ollama', nom: 'qwen3-8b-16k', disponible: true },
                { fournisseur: 'ollama', nom: 'qwen3:4b', disponible: true },
              ],
              lancerAgent,
            },
          },
        ],
      });
      vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    });

    it('US6-AC4 : le formulaire est pré-rempli ; modifier le modèle l’envoie en ajustement', async () => {
      const f = await creer();
      expect(f.nativeElement.querySelector('app-choix-modele .mat-mdc-select-value')?.textContent).toContain('qwen3-8b-16k');
      await saisir(f, 'textarea[name="tache"]', 'Résume');
      (f.nativeElement.querySelector('app-choix-modele .mat-mdc-select-trigger') as HTMLElement).click();
      f.detectChanges();
      await f.whenStable();
      (document.querySelector('mat-option[data-modele="ollama:qwen3:4b"]') as HTMLElement).click();
      f.detectChanges();
      await f.whenStable();
      (f.nativeElement.querySelector('button[type="submit"]') as HTMLButtonElement).click();
      await f.whenStable();
      expect(lancerAgent).toHaveBeenCalledWith({
        definitionId: 'd1',
        tache: 'Résume',
        ajustements: { modele: { fournisseur: 'ollama', nom: 'qwen3:4b' } },
      });
      expect(definition.modele.nom).toBe('qwen3-8b-16k');
    });

    it('US6-AC2 : un ajustement refusé est signalé sur le champ', async () => {
      lancerAgent.mockRejectedValue(
        new ErreurServeur({ code: 'validation', message: 'Les ajustements sont invalides.', champs: { maxEtapesParTour: 'Entre 1 et 200.' } }, 400),
      );
      const f = await creer();
      await saisir(f, 'textarea[name="tache"]', 't');
      await saisir(f, '[name="maxEtapesParTour"]', '500');
      (f.nativeElement.querySelector('button[type="submit"]') as HTMLButtonElement).click();
      await f.whenStable();
      f.detectChanges();
      expect(f.nativeElement.querySelector('[data-champ="maxEtapesParTour"]')?.textContent).toContain('Entre 1 et 200.');
    });
  });
});
