import type { Routes } from '@angular/router';

// L'écran des définitions (US6) arrive avec sa story.
export const routes: Routes = [
  { path: '', pathMatch: 'full', loadComponent: () => import('./tableau-de-bord/tableau-de-bord').then((m) => m.TableauDeBord) },
  { path: 'lancer', loadComponent: () => import('./lancement/lancement').then((m) => m.Lancement) },
  { path: 'agents/:id', loadComponent: () => import('./vue-agent/vue-agent').then((m) => m.VueAgent) },
  { path: '**', redirectTo: '' },
];
