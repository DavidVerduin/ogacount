import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', pathMatch: 'full', title: 'Ogacount', loadComponent: () => import('./pages/home.page').then((m) => m.HomePage) },
  { path: '**', redirectTo: '' },
];
