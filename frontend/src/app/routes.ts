import { Routes } from '@angular/router';
import { adminGuard, userGuard } from './core/session';

export const routes: Routes = [
  { path: '', pathMatch: 'full', title: 'Ogacount', loadComponent: () => import('./pages/home.page').then((m) => m.HomePage) },
  { path: 'entrar', title: 'Entrar · Ogacount', loadComponent: () => import('./pages/auth.page').then((m) => m.AuthPage) },
  { path: 'cuenta', title: 'Mi cuenta · Ogacount', canActivate: [userGuard], loadComponent: () => import('./pages/account.page').then((m) => m.AccountPage) },
  { path: 'admin', title: 'Administración · Ogacount', canActivate: [adminGuard], loadComponent: () => import('./pages/admin.page').then((m) => m.AdminPage) },
  { path: 'g/:group', title: 'Grupo · Ogacount', loadComponent: () => import('./pages/group.page').then((m) => m.GroupPage) },
  { path: '**', redirectTo: '' },
];
