// Bouton « Arrêter » (US5) : proposé seulement pour un agent actif, après confirmation.

import { Component, computed, inject, input, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { estActif, type StatutAgent } from '@pilote/shared';
import { ApiService } from '../../services/api.service';
import { confirmer } from '../../outils/confirmation';

@Component({
  selector: 'app-arret',
  imports: [MatButtonModule],
  template: `
    @if (actif()) {
      <button mat-stroked-button type="button" class="arreter" [disabled]="envoi()" (click)="arreter()">Arrêter</button>
    }
    @if (erreur(); as message) {
      <span class="erreur" role="alert">{{ message }}</span>
    }
  `,
  styles: `
    :host { display: inline-flex; align-items: center; gap: 8px; }
    .arreter { color: var(--mat-sys-error); }
    .erreur { color: var(--mat-sys-error); font-size: 13px; }
  `,
})
export class BoutonArret {
  private readonly api = inject(ApiService);
  private readonly dialogue = inject(MatDialog);
  readonly agentId = input.required<string>();
  readonly statut = input.required<StatutAgent>();

  protected readonly actif = computed(() => estActif(this.statut()));
  protected readonly envoi = signal(false);
  protected readonly erreur = signal<string | null>(null);

  protected async arreter(): Promise<void> {
    const ok = await confirmer(this.dialogue, {
      titre: "Arrêter l'agent ?",
      message:
        "L'agent cesse tout travail et ne pourra pas reprendre. Une demande de permission en attente sera refusée. " +
        'Sa conversation reste consultable.',
      action: 'Arrêter',
    });
    if (!ok) return;
    this.envoi.set(true);
    this.erreur.set(null);
    try {
      await this.api.arreterAgent(this.agentId());
    } catch (e) {
      this.erreur.set(e instanceof Error ? e.message : String(e));
    } finally {
      this.envoi.set(false);
    }
  }
}
