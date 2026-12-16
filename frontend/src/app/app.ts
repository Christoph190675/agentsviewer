import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { EvenementsService } from './services/evenements.service';
import { AgentsStore } from './services/agents.store';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, MatToolbarModule, MatButtonModule, MatIconModule],
  template: `
    <mat-toolbar class="barre">
      <span class="titre">Pilote</span>
      <a mat-button routerLink="/" routerLinkActive="actif" [routerLinkActiveOptions]="{ exact: true }">Tableau de bord</a>
      <a mat-button routerLink="/lancer" routerLinkActive="actif">Lancer un agent</a>
      <a mat-button routerLink="/definitions" routerLinkActive="actif">Définitions</a>
    </mat-toolbar>
    @if (evenements.connexionPerdue()) {
      <div class="bandeau" role="alert">Connexion au serveur perdue — nouvelle tentative en cours…</div>
    }
    <main>
      <router-outlet />
    </main>
  `,
  styles: `
    .barre { gap: 8px; }
    .titre { font-weight: 600; margin-right: 24px; }
    .actif { background: var(--mat-sys-secondary-container); }
    .bandeau {
      padding: 8px 16px;
      background: var(--mat-sys-error-container);
      color: var(--mat-sys-on-error-container);
    }
    main { padding: 16px 24px; max-width: 1100px; margin: 0 auto; }
  `,
})
export class App {
  protected readonly evenements = inject(EvenementsService);
  // Instancié ici pour ouvrir le flux d'événements dès le démarrage.
  private readonly store = inject(AgentsStore);
}
