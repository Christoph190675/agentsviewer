// Écran de lancement : choisir une définition, saisir la tâche, lancer — 3 actions (SC-001).
// Les champs de la définition sont pré-remplis et modifiables pour ce seul lancement (US6-AC4).

import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatExpansionModule } from '@angular/material/expansion';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import type { Definition, DefinitionSaisie, LancementAgent, ModeleDisponible, OutilPropose } from '@pilote/shared';
import { ApiService, ErreurServeur } from '../services/api.service';
import { ChampsDefinition, copier, type ErreursChamps, type ValeursDefinition } from '../definitions/champs-definition';

type Ajustements = NonNullable<LancementAgent['ajustements']>;
const CHAMPS_AJUSTABLES = ['promptSysteme', 'outils', 'dossierTravail', 'modele', 'maxEtapesParTour'] as const;

/** Champs dont la valeur diffère de la définition : seuls ceux-là sont envoyés. */
export function calculerAjustements(definition: DefinitionSaisie, valeurs: ValeursDefinition): Ajustements {
  const ajustements: Record<string, unknown> = {};
  for (const cle of CHAMPS_AJUSTABLES) {
    const valeur = cle === 'maxEtapesParTour' ? valeurs.maxEtapesParTour || null : valeurs[cle];
    if (JSON.stringify(valeur) !== JSON.stringify(definition[cle])) ajustements[cle] = valeur;
  }
  return ajustements as Ajustements;
}

@Component({
  selector: 'app-lancement',
  imports: [
    FormsModule,
    RouterLink,
    MatButtonModule,
    MatExpansionModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    ChampsDefinition,
  ],
  template: `
    <h1>Lancer un agent</h1>
    @if (definitions().length === 0 && charge()) {
      <div class="vide">
        <p>Aucune définition d'agent enregistrée.</p>
        <a mat-flat-button routerLink="/definitions">Créer une définition</a>
      </div>
    } @else {
      <form (ngSubmit)="lancer()" class="formulaire">
        <mat-form-field>
          <mat-label>Définition</mat-label>
          <mat-select name="definition" [(ngModel)]="definitionId" (selectionChange)="choisir()" required>
            @for (d of definitions(); track d.id) {
              <mat-option [value]="d.id">{{ d.nom }} — {{ d.modele.nom }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
        <mat-form-field>
          <mat-label>Tâche</mat-label>
          <textarea matInput name="tache" [(ngModel)]="tache" rows="5" required></textarea>
        </mat-form-field>
        @if (valeurs(); as v) {
          <mat-expansion-panel class="ajustements" [expanded]="aDesErreurs()">
            <mat-expansion-panel-header>
              <mat-panel-title>Ajuster pour ce lancement</mat-panel-title>
              <mat-panel-description>la définition enregistrée ne change pas</mat-panel-description>
            </mat-expansion-panel-header>
            <app-champs-definition [valeurs]="v" [outilsProposes]="outils()" [modeles]="modeles()" [erreurs]="erreurs()" [avecNom]="false" />
          </mat-expansion-panel>
        }
        @if (erreur()) {
          <p class="erreur" role="alert">{{ erreur() }}</p>
        }
        <button mat-flat-button type="submit" [disabled]="!definitionId || !tache.trim() || enCours()">Lancer</button>
      </form>
    }
  `,
  styles: `
    .formulaire { display: flex; flex-direction: column; max-width: 720px; gap: 4px; }
    .ajustements { margin-bottom: 16px; }
    .erreur { color: var(--mat-sys-error); }
    .vide { display: grid; justify-items: start; gap: 12px; color: var(--mat-sys-on-surface-variant); }
  `,
})
export class Lancement implements OnInit {
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);

  protected readonly definitions = signal<Definition[]>([]);
  protected readonly outils = signal<OutilPropose[]>([]);
  protected readonly modeles = signal<ModeleDisponible[]>([]);
  protected readonly valeurs = signal<ValeursDefinition | null>(null);
  protected readonly erreurs = signal<ErreursChamps>({});
  protected readonly charge = signal(false);
  protected readonly enCours = signal(false);
  protected readonly erreur = signal<string | null>(null);
  protected definitionId = '';
  protected tache = '';

  async ngOnInit(): Promise<void> {
    try {
      const [liste, outils] = await Promise.all([this.api.listerDefinitions(), this.api.listerOutils()]);
      this.definitions.set(liste);
      this.outils.set(outils);
      void this.api.listerModeles().then((m) => this.modeles.set(m), () => undefined);
      if (liste.length === 1) {
        this.definitionId = liste[0]!.id;
        this.choisir();
      }
    } catch (e) {
      this.erreur.set(e instanceof Error ? e.message : String(e));
    } finally {
      this.charge.set(true);
    }
  }

  private definition(): Definition | undefined {
    return this.definitions().find((d) => d.id === this.definitionId);
  }

  protected choisir(): void {
    const d = this.definition();
    this.valeurs.set(d ? copier(d) : null);
    this.erreurs.set({});
  }

  protected aDesErreurs(): boolean {
    return Object.keys(this.erreurs()).length > 0;
  }

  async lancer(): Promise<void> {
    const d = this.definition();
    const v = this.valeurs();
    this.enCours.set(true);
    this.erreur.set(null);
    this.erreurs.set({});
    try {
      const ajustements = d && v ? calculerAjustements(d, v) : {};
      const agent = await this.api.lancerAgent({
        definitionId: this.definitionId,
        tache: this.tache,
        ...(Object.keys(ajustements).length > 0 ? { ajustements } : {}),
      });
      await this.router.navigate(['/agents', agent.id]);
    } catch (e) {
      if (e instanceof ErreurServeur && e.erreur.champs) this.erreurs.set(e.erreur.champs as ErreursChamps);
      this.erreur.set(e instanceof Error ? e.message : String(e));
    } finally {
      this.enCours.set(false);
    }
  }
}
