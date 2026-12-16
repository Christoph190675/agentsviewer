import { Component, signal } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import type { ChoixModele, ModeleDisponible } from '@pilote/shared';
import { ChoixModeleChamp, libelleModele } from './choix-modele';

const RAISON = "Aucune clé d'API Anthropic n'est configurée sur le serveur.";

@Component({
  imports: [ChoixModeleChamp],
  template: `<app-choix-modele [modeles]="modeles()" [(valeur)]="valeur" />`,
})
class Hote {
  readonly modeles = signal<ModeleDisponible[]>([
    { fournisseur: 'ollama', nom: 'qwen3-8b-16k', disponible: true },
    { fournisseur: 'ollama', nom: 'qwen3:4b', disponible: true },
    { fournisseur: 'claude', nom: 'claude-sonnet-5-5', disponible: false, raison: RAISON },
  ]);
  valeur: ChoixModele = { fournisseur: 'ollama', nom: 'qwen3-8b-16k' };
}

describe('ChoixModeleChamp', () => {
  const ouvrir = async () => {
    const f = TestBed.createComponent(Hote);
    await f.whenStable();
    f.detectChanges();
    (f.nativeElement.querySelector('.mat-mdc-select-trigger') as HTMLElement).click();
    await stabiliser(f);
    return f;
  };
  const stabiliser = async (f: ComponentFixture<Hote>) => {
    f.detectChanges();
    await f.whenStable();
    f.detectChanges();
  };
  const option = (cle: string) => document.querySelector(`mat-option[data-modele="${cle}"]`) as HTMLElement | null;

  beforeEach(() => TestBed.configureTestingModule({ imports: [Hote] }));

  it('US7-AC1 : propose les modèles installés dans Ollama, dans un groupe « Local »', async () => {
    await ouvrir();
    const groupes = [...document.querySelectorAll('mat-optgroup')].map((g) => g.getAttribute('label') ?? g.textContent);
    expect(groupes.some((g) => g?.includes('Local'))).toBe(true);
    expect(option('ollama:qwen3-8b-16k')).not.toBeNull();
    expect(option('ollama:qwen3:4b')).not.toBeNull();
  });

  it('US7-AC1 : choisir un modèle met à jour la valeur (fournisseur et nom)', async () => {
    const f = await ouvrir();
    option('ollama:qwen3:4b')!.click();
    await stabiliser(f);
    expect(f.componentInstance.valeur).toEqual({ fournisseur: 'ollama', nom: 'qwen3:4b' });
  });

  it('US7-AC3 : un modèle Claude sans clé est grisé, avec la raison', async () => {
    const f = await ouvrir();
    const claude = option('claude:claude-sonnet-5-5')!;
    expect(claude.getAttribute('aria-disabled')).toBe('true');
    expect(claude.textContent).toContain(RAISON);
    claude.click();
    await stabiliser(f);
    expect(f.componentInstance.valeur.fournisseur).toBe('ollama');
  });

  it('US7-AC1 : sans modèle local, le groupe le dit', async () => {
    const f = TestBed.createComponent(Hote);
    f.componentInstance.modeles.set([]);
    f.componentInstance.valeur = { fournisseur: 'ollama', nom: '' };
    await f.whenStable();
    f.detectChanges();
    (f.nativeElement.querySelector('.mat-mdc-select-trigger') as HTMLElement).click();
    await stabiliser(f);
    expect(document.body.textContent).toContain('Ollama est-il démarré ?');
  });

  it('US7-AC5 : le libellé d’un modèle donne le fournisseur et le nom', () => {
    expect(libelleModele({ fournisseur: 'ollama', nom: 'qwen3-8b-16k' })).toBe('Local · qwen3-8b-16k');
    expect(libelleModele({ fournisseur: 'claude', nom: 'claude-sonnet-5-5' })).toBe('Claude · claude-sonnet-5-5');
  });
});
