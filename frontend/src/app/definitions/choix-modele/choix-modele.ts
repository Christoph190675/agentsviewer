// Choix du modèle (US7) : groupes Local / Claude ; modèles indisponibles grisés avec leur raison.
// Le modèle courant reste sélectionnable même s'il n'est plus proposé (modèle désinstallé…).

import { Component, computed, input, model } from '@angular/core';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import type { ChoixModele, Fournisseur, ModeleDisponible } from '@pilote/shared';

export const LIBELLES_FOURNISSEUR: Record<Fournisseur, string> = { ollama: 'Local', claude: 'Claude' };

export function libelleModele(m: ChoixModele): string {
  return `${LIBELLES_FOURNISSEUR[m.fournisseur]} · ${m.nom}`;
}

const cle = (m: ChoixModele) => `${m.fournisseur}:${m.nom}`;

interface Groupe {
  fournisseur: Fournisseur;
  libelle: string;
  modeles: ModeleDisponible[];
  vide: string;
}

@Component({
  selector: 'app-choix-modele',
  imports: [MatFormFieldModule, MatSelectModule],
  template: `
    <mat-form-field class="choix">
      <mat-label>Modèle</mat-label>
      <mat-select [value]="cleCourante()" (selectionChange)="choisir($event.value)" name="modele">
        @for (g of groupes(); track g.fournisseur) {
          <mat-optgroup [label]="g.libelle">
            @for (m of g.modeles; track m.nom) {
              <mat-option [value]="cle(m)" [disabled]="!m.disponible" [attr.data-modele]="cle(m)">
                {{ m.nom }}
                @if (!m.disponible && m.raison) {
                  <span class="raison"> — {{ m.raison }}</span>
                }
              </mat-option>
            } @empty {
              <mat-option disabled class="vide">{{ g.vide }}</mat-option>
            }
          </mat-optgroup>
        }
      </mat-select>
      @if (erreur()) {
        <mat-hint class="erreur" data-champ="modele">{{ erreur() }}</mat-hint>
      } @else if (raisonCourante()) {
        <mat-hint class="erreur">{{ raisonCourante() }}</mat-hint>
      }
    </mat-form-field>
  `,
  styles: `
    .choix { width: 100%; }
    .raison { font-size: 12px; color: var(--mat-sys-on-surface-variant); }
    .erreur { color: var(--mat-sys-error); }
  `,
})
export class ChoixModeleChamp {
  readonly modeles = input.required<ModeleDisponible[]>();
  readonly valeur = model.required<ChoixModele>();
  readonly erreur = input<string | undefined>();

  protected readonly cle = cle;
  protected readonly cleCourante = computed(() => cle(this.valeur()));

  protected readonly groupes = computed<Groupe[]>(() => {
    const liste = [...this.modeles()];
    const courant = this.valeur();
    if (courant.nom && !liste.some((m) => cle(m) === cle(courant))) {
      liste.unshift({ ...courant, disponible: true, raison: undefined });
    }
    return (['ollama', 'claude'] as const).map((f) => ({
      fournisseur: f,
      libelle: f === 'ollama' ? 'Local (Ollama)' : 'Claude (API)',
      modeles: liste.filter((m) => m.fournisseur === f),
      vide: f === 'ollama' ? 'Aucun modèle local : Ollama est-il démarré ?' : 'Aucun modèle Claude configuré',
    }));
  });

  /** Le modèle choisi est connu mais indisponible (ex. Claude sans clé) : on le dit tout de suite. */
  protected readonly raisonCourante = computed(
    () => this.modeles().find((m) => cle(m) === this.cleCourante() && !m.disponible)?.raison ?? null,
  );

  protected choisir(valeur: string): void {
    const i = valeur.indexOf(':');
    this.valeur.set({ fournisseur: valeur.slice(0, i) as Fournisseur, nom: valeur.slice(i + 1) });
  }
}
