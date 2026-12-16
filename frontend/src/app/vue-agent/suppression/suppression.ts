// Bouton « Supprimer » (US8-AC3) : seulement pour un agent fini, après confirmation ; retour au
// tableau de bord.

import { Component, computed, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { estDefinitif, type StatutAgent } from '@pilote/shared';
import { ApiService } from '../../services/api.service';
import { confirmer } from '../../outils/confirmation';

@Component({
  selector: 'app-suppression',
  imports: [MatButtonModule],
  template: `
    @if (fini()) {
      <button mat-button type="button" class="supprimer" [disabled]="envoi()" (click)="supprimer()">Supprimer</button>
    }
    @if (erreur(); as message) {
      <span class="erreur" role="alert">{{ message }}</span>
    }
  `,
  styles: `
    :host { display: inline-flex; align-items: center; gap: 8px; }
    .supprimer { color: var(--mat-sys-error); }
    .erreur { color: var(--mat-sys-error); font-size: 13px; }
  `,
})
export class BoutonSuppression {
  private readonly api = inject(ApiService);
  private readonly dialogue = inject(MatDialog);
  private readonly router = inject(Router);
  readonly agentId = input.required<string>();
  readonly statut = input.required<StatutAgent>();

  protected readonly fini = computed(() => estDefinitif(this.statut()));
  protected readonly envoi = signal(false);
  protected readonly erreur = signal<string | null>(null);

  protected async supprimer(): Promise<void> {
    const ok = await confirmer(this.dialogue, {
      titre: "Supprimer l'agent ?",
      message: "L'agent et toute sa conversation seront effacés définitivement de l'historique.",
      action: 'Supprimer',
    });
    if (!ok) return;
    this.envoi.set(true);
    this.erreur.set(null);
    try {
      await this.api.supprimerAgent(this.agentId());
      await this.router.navigate(['/']);
    } catch (e) {
      this.erreur.set(e instanceof Error ? e.message : String(e));
    } finally {
      this.envoi.set(false);
    }
  }
}
