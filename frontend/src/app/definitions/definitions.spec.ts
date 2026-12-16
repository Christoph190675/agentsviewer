import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { Subject, of } from 'rxjs';
import type { Definition, Evenement, OutilPropose } from '@pilote/shared';
import { ApiService, ErreurServeur } from '../services/api.service';
import { EvenementsService } from '../services/evenements.service';
import { Definitions } from './definitions';

const OUTILS: OutilPropose[] = [
  { nom: 'Read', automatiquePossible: true },
  { nom: 'Write', automatiquePossible: true },
  { nom: 'Bash', automatiquePossible: false },
];

export const definitionTest = (id: string, nom: string): Definition => ({
  id,
  nom,
  promptSysteme: 'Tu résumes.',
  outils: [{ nom: 'Read', mode: 'automatique' }],
  dossierTravail: 'C:\\travail',
  modele: { fournisseur: 'ollama', nom: 'qwen3-8b-16k' },
  maxEtapesParTour: null,
  creeLe: '',
  modifieLe: '',
});

describe('Definitions', () => {
  let api: Record<string, ReturnType<typeof vi.fn>>;
  let confirmation: boolean;
  let evenements: Subject<Evenement>;

  const afficher = async () => {
    const f = TestBed.createComponent(Definitions);
    await f.whenStable();
    f.detectChanges();
    await f.whenStable();
    f.detectChanges();
    return f;
  };
  type F = ComponentFixture<Definitions>;
  const bouton = (f: F, texte: string) =>
    [...f.nativeElement.querySelectorAll('button')].find((b) => b.textContent?.trim() === texte) as HTMLButtonElement;
  const stabiliser = async (f: F) => {
    f.detectChanges();
    await f.whenStable();
    f.detectChanges();
  };
  const saisir = async (f: F, nom: string, valeur: string) => {
    const champ = f.nativeElement.querySelector(`[name="${nom}"]`) as HTMLInputElement;
    champ.value = valeur;
    champ.dispatchEvent(new Event('input'));
    await stabiliser(f);
  };
  const cocher = async (f: F, outil: string) => {
    (f.nativeElement.querySelector(`[data-outil="${outil}"] input[type="checkbox"]`) as HTMLInputElement).click();
    await stabiliser(f);
  };

  beforeEach(() => {
    confirmation = true;
    evenements = new Subject();
    api = {
      listerDefinitions: vi.fn(async () => [definitionTest('d1', 'Résumeur')]),
      listerOutils: vi.fn(async () => OUTILS),
      listerModeles: vi.fn(async () => [{ fournisseur: 'ollama', nom: 'qwen3-8b-16k', disponible: true }]),
      creerDefinition: vi.fn(async () => definitionTest('d2', 'Traducteur')),
      modifierDefinition: vi.fn(async () => definitionTest('d1', 'Résumeur')),
      supprimerDefinition: vi.fn(async () => undefined),
    };
    TestBed.configureTestingModule({
      imports: [Definitions],
      providers: [
        { provide: ApiService, useValue: api },
        { provide: EvenementsService, useValue: { evenements } },
        { provide: MatDialog, useValue: { open: () => ({ afterClosed: () => of(confirmation) }) } },
      ],
    });
  });

  it('US6-AC1 : créer une définition avec nom, prompt, outils, dossier, modèle et limite d’étapes', async () => {
    const f = await afficher();
    bouton(f, 'Nouvelle définition').click();
    await stabiliser(f);
    await saisir(f, 'nom', 'Traducteur');
    await saisir(f, 'promptSysteme', 'Tu traduis.');
    await cocher(f, 'Read');
    await cocher(f, 'Bash');
    await saisir(f, 'dossierTravail', 'C:\\travail');
    await saisir(f, 'maxEtapesParTour', '8');
    bouton(f, 'Enregistrer').click();
    await stabiliser(f);
    expect(api['creerDefinition']).toHaveBeenCalledWith({
      nom: 'Traducteur',
      promptSysteme: 'Tu traduis.',
      outils: [
        { nom: 'Read', mode: 'automatique' },
        { nom: 'Bash', mode: 'validation' },
      ],
      dossierTravail: 'C:\\travail',
      modele: { fournisseur: 'ollama', nom: 'qwen3-8b-16k' },
      maxEtapesParTour: 8,
    });
    await stabiliser(f);
    expect(api['listerDefinitions']).toHaveBeenCalledTimes(2);
    expect(f.nativeElement.querySelector('app-champs-definition')).toBeNull();
  });

  it('US6-AC2 : les erreurs du serveur sont affichées sous chaque champ en cause', async () => {
    api['creerDefinition']!.mockRejectedValue(
      new ErreurServeur(
        {
          code: 'validation',
          message: 'La définition est invalide.',
          champs: { nom: 'Le nom est obligatoire.', dossierTravail: "Le dossier « C:\\x » n'existe pas.", modele: 'Le modèle est obligatoire.' },
        },
        400,
      ),
    );
    const f = await afficher();
    bouton(f, 'Nouvelle définition').click();
    await stabiliser(f);
    bouton(f, 'Enregistrer').click();
    await stabiliser(f);
    const erreur = (champ: string) => f.nativeElement.querySelector(`[data-champ="${champ}"]`)?.textContent?.trim();
    expect(erreur('nom')).toBe('Le nom est obligatoire.');
    expect(erreur('dossierTravail')).toContain("n'existe pas");
    expect(erreur('modele')).toBe('Le modèle est obligatoire.');
    expect(f.nativeElement.querySelector('app-champs-definition')).not.toBeNull();
  });

  it('US6-AC6 : un nom déjà utilisé est signalé sur le champ nom', async () => {
    api['creerDefinition']!.mockRejectedValue(
      new ErreurServeur({ code: 'nom_deja_utilise', message: 'Ce nom est déjà utilisé.', champs: { nom: 'Ce nom est déjà utilisé.' } }, 409),
    );
    const f = await afficher();
    bouton(f, 'Nouvelle définition').click();
    await stabiliser(f);
    bouton(f, 'Enregistrer').click();
    await stabiliser(f);
    expect(f.nativeElement.querySelector('[data-champ="nom"]')?.textContent).toContain('déjà utilisé');
  });

  it('US6-AC3 : modifier une définition existante', async () => {
    const f = await afficher();
    (f.nativeElement.querySelector('[data-id="d1"] .nom') as HTMLButtonElement).click();
    await stabiliser(f);
    expect((f.nativeElement.querySelector('[name="nom"]') as HTMLInputElement).value).toBe('Résumeur');
    await saisir(f, 'promptSysteme', 'Tu résumes en une phrase.');
    bouton(f, 'Enregistrer').click();
    await stabiliser(f);
    expect(api['modifierDefinition']).toHaveBeenCalledWith('d1', expect.objectContaining({ promptSysteme: 'Tu résumes en une phrase.' }));
  });

  it('US6-AC2 : Bash ne peut être que « soumis à validation »', async () => {
    const f = await afficher();
    bouton(f, 'Nouvelle définition').click();
    await stabiliser(f);
    await cocher(f, 'Bash');
    (f.nativeElement.querySelector('[data-outil="Bash"] mat-select .mat-mdc-select-trigger') as HTMLElement).click();
    await stabiliser(f);
    const options = [...document.querySelectorAll('mat-option')].map((o) => o.textContent?.trim());
    expect(options).toEqual(['soumis à validation']);
  });

  it('US6-AC5 : supprimer après confirmation', async () => {
    const f = await afficher();
    (f.nativeElement.querySelector('[data-id="d1"] .supprimer') as HTMLButtonElement).click();
    await stabiliser(f);
    expect(api['supprimerDefinition']).toHaveBeenCalledWith('d1');
  });

  it('US6-AC5 : sans confirmation, rien n’est supprimé', async () => {
    confirmation = false;
    const f = await afficher();
    (f.nativeElement.querySelector('[data-id="d1"] .supprimer') as HTMLButtonElement).click();
    await stabiliser(f);
    expect(api['supprimerDefinition']).not.toHaveBeenCalled();
  });

  it('la liste se recharge quand une définition est modifiée ailleurs', async () => {
    await afficher();
    evenements.next({ type: 'definitions_modifiees' });
    expect(api['listerDefinitions']).toHaveBeenCalledTimes(2);
  });
});
