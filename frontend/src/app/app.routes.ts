import type { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', pathMatch: 'full', loadComponent: () => import('./tableau-de-bord/tableau-de-bord').then((m) => m.TableauDeBord) },
  { path: 'definitions', loadComponent: () => import('./definitions/definitions').then((m) => m.Definitions) },
  { path: 'lancer', loadComponent: () => import('./lancement/lancement').then((m) => m.Lancement) },
  { path: 'agents/:id', loadComponent: () => import('./vue-agent/vue-agent').then((m) => m.VueAgent) },
  { path: '**', redirectTo: '' },
];
