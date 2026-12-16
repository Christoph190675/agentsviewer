// Champs d'une définition, partagés par l'écran des définitions (US6-AC1) et le lancement
// (ajustements ponctuels, US6-AC4). Les valeurs sont modifiées sur place ; les erreurs par champ
// viennent du serveur (US6-AC2).

import { Component, input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import type { DefinitionSaisie, ModeOutil, OutilPropose } from '@pilote/shared';

export type ValeursDefinition = DefinitionSaisie;
export type ErreursChamps = Partial<Record<keyof DefinitionSaisie, string>>;

export function valeursVides(): ValeursDefinition {
  return {
    nom: '',
    promptSysteme: '',
    outils: [],
    dossierTravail: '',
    modele: { fournisseur: 'ollama', nom: 'qwen3-8b-16k' },
    maxEtapesParTour: null,
  };
}

export function copier(v: DefinitionSaisie): ValeursDefinition {
  return {
    nom: v.nom,
    promptSysteme: v.promptSysteme,
    outils: v.outils.map((o) => ({ ...o })),
    dossierTravail: v.dossierTravail,
    modele: { ...v.modele },
    maxEtapesParTour: v.maxEtapesParTour,
  };
}

@Component({
  selector: 'app-champs-definition',
  imports: [FormsModule, MatCheckboxModule, MatFormFieldModule, MatInputModule, MatSelectModule],
  template: `
    @let v = valeurs();
    @let e = erreurs();
    <div class="champs">
      @if (avecNom()) {
        <mat-form-field>
          <mat-label>Nom</mat-label>
          <input matInput name="nom" [(ngModel)]="v.nom" [ngModelOptions]="{ standalone: true }" maxlength="80" />
          @if (e.nom) {
            <mat-hint class="erreur" data-champ="nom">{{ e.nom }}</mat-hint>
          }
        </mat-form-field>
      }
      <mat-form-field>
        <mat-label>Prompt système</mat-label>
        <textarea matInput name="promptSysteme" rows="5" [(ngModel)]="v.promptSysteme" [ngModelOptions]="{ standalone: true }"></textarea>
        @if (e.promptSysteme) {
          <mat-hint class="erreur" data-champ="promptSysteme">{{ e.promptSysteme }}</mat-hint>
        }
      </mat-form-field>

      <fieldset class="outils">
        <legend>Outils</legend>
        @for (o of outilsProposes(); track o.nom) {
          <div class="outil" [attr.data-outil]="o.nom">
            <mat-checkbox [checked]="inclus(o.nom)" (change)="basculer(o, $event.checked)">{{ o.nom }}</mat-checkbox>
            @if (inclus(o.nom)) {
              <mat-select
                class="mode"
                [value]="mode(o.nom)"
                (selectionChange)="changerMode(o.nom, $event.value)"
                [attr.aria-label]="'Mode de ' + o.nom"
              >
                @if (o.automatiquePossible) {
                  <mat-option value="automatique">automatique</mat-option>
                }
                <mat-option value="validation">soumis à validation</mat-option>
              </mat-select>
            }
          </div>
        }
        @if (e.outils) {
          <p class="erreur" data-champ="outils">{{ e.outils }}</p>
        }
      </fieldset>

      <mat-form-field>
        <mat-label>Dossier de travail (chemin absolu)</mat-label>
        <input matInput name="dossierTravail" [(ngModel)]="v.dossierTravail" [ngModelOptions]="{ standalone: true }" />
        @if (e.dossierTravail) {
          <mat-hint class="erreur" data-champ="dossierTravail">{{ e.dossierTravail }}</mat-hint>
        }
      </mat-form-field>

      <div class="ligne">
        <mat-form-field>
          <mat-label>Fournisseur</mat-label>
          <mat-select name="fournisseur" [(ngModel)]="v.modele.fournisseur" [ngModelOptions]="{ standalone: true }">
            <mat-option value="ollama">Local (Ollama)</mat-option>
            <mat-option value="claude">Claude</mat-option>
          </mat-select>
        </mat-form-field>
        <mat-form-field class="large">
          <mat-label>Modèle</mat-label>
          <input matInput name="modele" [(ngModel)]="v.modele.nom" [ngModelOptions]="{ standalone: true }" />
          @if (e.modele) {
            <mat-hint class="erreur" data-champ="modele">{{ e.modele }}</mat-hint>
          }
        </mat-form-field>
        <mat-form-field>
          <mat-label>Étapes max. par tour</mat-label>
          <input
            matInput
            type="number"
            name="maxEtapesParTour"
            min="1"
            max="200"
            placeholder="20 par défaut"
            [(ngModel)]="v.maxEtapesParTour"
            [ngModelOptions]="{ standalone: true }"
          />
          @if (e.maxEtapesParTour) {
            <mat-hint class="erreur" data-champ="maxEtapesParTour">{{ e.maxEtapesParTour }}</mat-hint>
          }
        </mat-form-field>
      </div>
    </div>
  `,
  styles: `
    .champs { display: flex; flex-direction: column; gap: 4px; }
    .outils { border: 1px solid var(--mat-sys-outline-variant); border-radius: 8px; padding: 8px 12px; margin: 0 0 16px; }
    .outil { display: flex; align-items: center; gap: 12px; min-height: 40px; }
    .mode { width: 200px; }
    .ligne { display: flex; gap: 12px; flex-wrap: wrap; }
    .large { flex: 1; }
    .erreur { color: var(--mat-sys-error); }
  `,
})
export class ChampsDefinition {
  readonly valeurs = input.required<ValeursDefinition>();
  readonly outilsProposes = input.required<OutilPropose[]>();
  readonly erreurs = input<ErreursChamps>({});
  readonly avecNom = input(true);

  protected inclus(nom: string): boolean {
    return this.valeurs().outils.some((o) => o.nom === nom);
  }

  protected mode(nom: string): ModeOutil | undefined {
    return this.valeurs().outils.find((o) => o.nom === nom)?.mode;
  }

  protected basculer(o: OutilPropose, coche: boolean): void {
    const v = this.valeurs();
    v.outils = coche
      ? [...v.outils.filter((x) => x.nom !== o.nom), { nom: o.nom, mode: o.automatiquePossible ? 'automatique' : 'validation' }]
      : v.outils.filter((x) => x.nom !== o.nom);
  }

  protected changerMode(nom: string, mode: ModeOutil): void {
    const v = this.valeurs();
    v.outils = v.outils.map((o) => (o.nom === nom ? { ...o, mode } : o));
  }
}
