// Écran de lancement (US1) : choisir une définition, saisir la tâche, lancer — 3 actions (SC-001).
// Les ajustements ponctuels de la définition arrivent avec US6.

import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import type { Definition } from '@pilote/shared';
import { ApiService } from '../services/api.service';

@Component({
  selector: 'app-lancement',
  imports: [FormsModule, MatButtonModule, MatFormFieldModule, MatInputModule, MatSelectModule],
  template: `
    <h1>Lancer un agent</h1>
    @if (definitions().length === 0 && charge()) {
      <p class="vide">
        Aucune définition d'agent enregistrée. En attendant l'écran des définitions, créez-en une avec
        <code>POST /api/definitions</code> (voir le quickstart).
      </p>
    } @else {
      <form (ngSubmit)="lancer()" class="formulaire">
        <mat-form-field>
          <mat-label>Définition</mat-label>
          <mat-select name="definition" [(ngModel)]="definitionId" required>
            @for (d of definitions(); track d.id) {
              <mat-option [value]="d.id">{{ d.nom }} — {{ d.modele.nom }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
        <mat-form-field>
          <mat-label>Tâche</mat-label>
          <textarea matInput name="tache" [(ngModel)]="tache" rows="5" required></textarea>
        </mat-form-field>
        @if (erreur()) {
          <p class="erreur" role="alert">{{ erreur() }}</p>
        }
        <button mat-flat-button type="submit" [disabled]="!definitionId || !tache.trim() || enCours()">Lancer</button>
      </form>
    }
  `,
  styles: `
    .formulaire { display: flex; flex-direction: column; max-width: 720px; }
    .erreur { color: var(--mat-sys-error); }
    .vide { color: var(--mat-sys-on-surface-variant); }
  `,
})
export class Lancement implements OnInit {
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);

  protected readonly definitions = signal<Definition[]>([]);
  protected readonly charge = signal(false);
  protected readonly enCours = signal(false);
  protected readonly erreur = signal<string | null>(null);
  protected definitionId = '';
  protected tache = '';

  async ngOnInit(): Promise<void> {
    try {
      const liste = await this.api.listerDefinitions();
      this.definitions.set(liste);
      if (liste.length === 1) this.definitionId = liste[0]!.id;
    } catch (e) {
      this.erreur.set(e instanceof Error ? e.message : String(e));
    } finally {
      this.charge.set(true);
    }
  }

  async lancer(): Promise<void> {
    this.enCours.set(true);
    this.erreur.set(null);
    try {
      const agent = await this.api.lancerAgent({ definitionId: this.definitionId, tache: this.tache });
      await this.router.navigate(['/agents', agent.id]);
    } catch (e) {
      this.erreur.set(e instanceof Error ? e.message : String(e));
    } finally {
      this.enCours.set(false);
    }
  }
}
