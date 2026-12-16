// Tableau de bord (US2) : tous les agents, du plus récent au plus ancien, mis à jour en temps réel.

import { Component, OnDestroy, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatTableModule } from '@angular/material/table';
import { LIBELLES_STATUT, type AgentResume } from '@pilote/shared';
import { AgentsStore } from '../services/agents.store';
import { ecart, formaterDuree } from '../outils/duree';

export function libelleStatut(a: Pick<AgentResume, 'statut' | 'rangFile'>): string {
  return a.statut === 'en_file' && a.rangFile !== null
    ? `${LIBELLES_STATUT.en_file} (rang ${a.rangFile})`
    : LIBELLES_STATUT[a.statut];
}

@Component({
  selector: 'app-tableau-de-bord',
  imports: [RouterLink, MatButtonModule, MatTableModule],
  template: `
    <h1>Agents</h1>
    @if (agents().length === 0) {
      <div class="vide">
        <p>Aucun agent lancé pour l'instant.</p>
        <a mat-flat-button routerLink="/lancer">Lancer un agent</a>
      </div>
    } @else {
      <table mat-table [dataSource]="agents()">
        <ng-container matColumnDef="nom">
          <th mat-header-cell *matHeaderCellDef>Agent</th>
          <td mat-cell *matCellDef="let a">{{ a.nomDefinition }}</td>
        </ng-container>
        <ng-container matColumnDef="tache">
          <th mat-header-cell *matHeaderCellDef>Tâche</th>
          <td mat-cell *matCellDef="let a" class="tache">{{ a.debutTache }}</td>
        </ng-container>
        <ng-container matColumnDef="statut">
          <th mat-header-cell *matHeaderCellDef>Statut</th>
          <td mat-cell *matCellDef="let a">
            <span class="statut" [attr.data-statut]="a.statut">{{ libelle(a) }}</span>
          </td>
        </ng-container>
        <ng-container matColumnDef="modele">
          <th mat-header-cell *matHeaderCellDef>Modèle</th>
          <td mat-cell *matCellDef="let a">
            {{ a.modele.fournisseur === 'ollama' ? 'Local' : 'Claude' }} · {{ a.modele.nom }}
          </td>
        </ng-container>
        <ng-container matColumnDef="duree">
          <th mat-header-cell *matHeaderCellDef>Durée</th>
          <td mat-cell *matCellDef="let a" class="duree">{{ duree(a) }}</td>
        </ng-container>
        <tr mat-header-row *matHeaderRowDef="colonnes"></tr>
        <tr
          mat-row
          *matRowDef="let a; columns: colonnes"
          class="ligne"
          [class.attend]="a.attendUtilisateur"
          [attr.data-id]="a.id"
          tabindex="0"
          (click)="ouvrir(a)"
          (keydown.enter)="ouvrir(a)"
        ></tr>
      </table>
    }
  `,
  styles: `
    table { width: 100%; }
    .ligne { cursor: pointer; }
    .ligne:hover { background: var(--mat-sys-surface-container); }
    .attend { background: var(--mat-sys-tertiary-container); }
    .attend .statut { font-weight: 600; }
    .tache { max-width: 420px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .duree { font-variant-numeric: tabular-nums; white-space: nowrap; }
    .statut[data-statut='erreur'] { color: var(--mat-sys-error); }
    .vide { display: grid; justify-items: start; gap: 12px; }
  `,
})
export class TableauDeBord implements OnDestroy {
  private readonly router = inject(Router);
  protected readonly agents = inject(AgentsStore).agents;
  protected readonly colonnes = ['nom', 'tache', 'statut', 'modele', 'duree'];
  /** Horloge de l'affichage : la durée des agents actifs avance chaque seconde (US2-AC4). */
  protected readonly maintenant = signal(new Date());
  private readonly minuterie = setInterval(() => this.maintenant.set(new Date()), 1000);

  ngOnDestroy(): void {
    clearInterval(this.minuterie);
  }

  protected libelle(a: AgentResume): string {
    return libelleStatut(a);
  }

  /** Depuis le lancement ; figée à la date de fin (FR-017). */
  protected duree(a: AgentResume): string {
    return formaterDuree(ecart(a.lanceLe, a.finiLe ?? this.maintenant()));
  }

  protected ouvrir(a: AgentResume): void {
    void this.router.navigate(['/agents', a.id]);
  }
}
