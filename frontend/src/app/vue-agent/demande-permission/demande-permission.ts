// Carte d'une demande de permission en attente (US3) : outil, paramètres complets, trois décisions.

import { Component, inject, input, signal } from '@angular/core';
import { JsonPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import type { ChoixDecision } from '@pilote/shared';
import { ApiService } from '../../services/api.service';

export interface DemandeAffichee {
  demandeId: string;
  outil: string;
  parametres: Record<string, unknown>;
}

@Component({
  selector: 'app-demande-permission',
  imports: [JsonPipe, FormsModule, MatButtonModule, MatFormFieldModule, MatInputModule],
  template: `
    <section class="carte" role="region" aria-label="Demande de permission">
      <p class="titre">L'agent demande à utiliser <strong>{{ demande().outil }}</strong></p>
      <pre class="parametres">{{ demande().parametres | json }}</pre>
      <mat-form-field class="motif" subscriptSizing="dynamic">
        <mat-label>Motif du refus (facultatif)</mat-label>
        <textarea matInput rows="2" name="motif" [(ngModel)]="motif" [disabled]="envoi()"></textarea>
      </mat-form-field>
      <div class="actions">
        <button mat-flat-button type="button" [disabled]="envoi()" (click)="decider('autoriser_une_fois')">
          Autoriser
        </button>
        <button mat-stroked-button type="button" [disabled]="envoi()" (click)="decider('autoriser_pour_la_suite')">
          Toujours autoriser cet outil pour cet agent
        </button>
        <button mat-stroked-button type="button" class="refuser" [disabled]="envoi()" (click)="decider('refuser')">
          Refuser
        </button>
      </div>
      @if (erreur(); as message) {
        <p class="erreur" role="alert">{{ message }}</p>
      }
    </section>
  `,
  styles: `
    .carte {
      border: 2px solid var(--mat-sys-tertiary);
      background: var(--mat-sys-tertiary-container);
      color: var(--mat-sys-on-tertiary-container);
      border-radius: 12px;
      padding: 12px 16px;
      display: grid;
      gap: 8px;
    }
    .titre { margin: 0; }
    .parametres { white-space: pre-wrap; word-break: break-word; max-height: 360px; overflow: auto; font-size: 12px; margin: 0; }
    .motif { width: 100%; }
    .actions { display: flex; flex-wrap: wrap; gap: 8px; }
    .refuser { color: var(--mat-sys-error); }
    .erreur { color: var(--mat-sys-error); margin: 0; }
  `,
})
export class DemandePermissionCarte {
  private readonly api = inject(ApiService);
  readonly agentId = input.required<string>();
  readonly demande = input.required<DemandeAffichee>();

  protected motif = '';
  protected readonly envoi = signal(false);
  protected readonly erreur = signal<string | null>(null);

  protected async decider(decision: ChoixDecision): Promise<void> {
    this.envoi.set(true);
    this.erreur.set(null);
    const motif = this.motif.trim();
    try {
      // La carte disparaît quand l'élément « decision_permission » arrive par le WebSocket.
      await this.api.deciderPermission(this.agentId(), this.demande().demandeId, {
        decision,
        ...(decision === 'refuser' && motif !== '' ? { motif } : {}),
      });
    } catch (e) {
      this.erreur.set(e instanceof Error ? e.message : String(e));
      this.envoi.set(false);
    }
  }
}
