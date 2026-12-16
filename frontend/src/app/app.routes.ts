import type { Routes } from '@angular/router';

// Le tableau de bord (US2) et l'écran des définitions (US6) arrivent avec leurs stories :
// en attendant, l'accueil mène au lancement.
export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'lancer' },
  { path: 'lancer', loadComponent: () => import('./lancement/lancement').then((m) => m.Lancement) },
  { path: 'agents/:id', loadComponent: () => import('./vue-agent/vue-agent').then((m) => m.VueAgent) },
  { path: '**', redirectTo: 'lancer' },
];
