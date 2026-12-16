// Zone de réponse à un agent (US4) : actif seulement quand l'agent attend une réponse.

import { Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { estActif, type StatutAgent } from '@pilote/shared';
import { ApiService } from '../../services/api.service';

const RAISONS: Partial<Record<StatutAgent, string>> = {
  en_cours: "L'agent travaille : vous pourrez répondre à la fin de son tour.",
  en_file: "L'agent attend son tour : vous pourrez répondre à la fin de son tour.",
  attente_permission: "Répondez d'abord à la demande de permission.",
};

@Component({
  selector: 'app-saisie',
  imports: [FormsModule, MatButtonModule, MatFormFieldModule, MatInputModule],
  template: `
    @if (actif()) {
      <form class="saisie" (ngSubmit)="envoyer()">
        <mat-form-field class="champ" subscriptSizing="dynamic">
          <mat-label>Votre réponse à l'agent</mat-label>
          <textarea
            matInput
            rows="3"
            name="texte"
            [(ngModel)]="texte"
            [disabled]="!disponible() || envoi()"
            (keydown.control.enter)="envoyer()"
          ></textarea>
          @if (!disponible()) {
            <mat-hint>{{ raison() }}</mat-hint>
          }
        </mat-form-field>
        <div class="actions">
          <button mat-flat-button type="submit" [disabled]="!disponible() || envoi() || texte.trim() === ''">
            Envoyer
          </button>
          <button mat-stroked-button type="button" [disabled]="!disponible() || envoi()" (click)="terminer()">
            Terminer
          </button>
        </div>
        @if (erreur(); as message) {
          <p class="erreur" role="alert">{{ message }}</p>
        }
      </form>
    }
  `,
  styles: `
    .saisie { display: grid; gap: 8px; margin-top: 16px; }
    .champ { width: 100%; }
    .actions { display: flex; gap: 8px; }
    .erreur { color: var(--mat-sys-error); margin: 0; }
  `,
})
export class Saisie {
  private readonly api = inject(ApiService);
  readonly agentId = input.required<string>();
  readonly statut = input.required<StatutAgent>();

  protected texte = '';
  protected readonly envoi = signal(false);
  protected readonly erreur = signal<string | null>(null);
  /** Pas de saisie pour un agent fini (terminé, arrêté, en erreur, interrompu). */
  protected readonly actif = computed(() => estActif(this.statut()));
  /** Seul un agent qui attend une réponse peut recevoir un message (FR-023, US4-AC4). */
  protected readonly disponible = computed(() => this.statut() === 'attente_reponse');
  protected readonly raison = computed(() => RAISONS[this.statut()] ?? '');

  protected async envoyer(): Promise<void> {
    const texte = this.texte.trim();
    if (!this.disponible() || this.envoi() || texte === '') return;
    await this.executer(async () => {
      await this.api.envoyerMessage(this.agentId(), texte);
      this.texte = '';
    });
  }

  protected async terminer(): Promise<void> {
    await this.executer(() => this.api.terminerAgent(this.agentId()));
  }

  private async executer(action: () => Promise<void>): Promise<void> {
    this.envoi.set(true);
    this.erreur.set(null);
    try {
      await action();
    } catch (e) {
      this.erreur.set(e instanceof Error ? e.message : String(e));
    } finally {
      this.envoi.set(false);
    }
  }
}
