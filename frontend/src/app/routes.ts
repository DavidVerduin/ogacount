import { Routes } from '@angular/router';
import { insideGuard } from './core/here';
import { adminGuard, userGuard } from './core/session';

export const routes: Routes = [
  { path: '', pathMatch: 'full', title: 'Ogacount', loadComponent: () => import('./pages/home.page').then((m) => m.HomePage) },
  { path: 'entrar', title: 'Entrar · Ogacount', loadComponent: () => import('./pages/auth.page').then((m) => m.AuthPage) },
  { path: 'cuenta/aplicaciones', title: 'Otras aplicaciones · Ogacount', canActivate: [userGuard], loadComponent: () => import('./pages/apps.page').then((m) => m.AppsPage) },
  { path: 'cuenta', title: 'Mi cuenta · Ogacount', canActivate: [userGuard], loadComponent: () => import('./pages/account.page').then((m) => m.AccountPage) },
  { path: 'admin', title: 'Administración · Ogacount', canActivate: [adminGuard], loadComponent: () => import('./pages/admin.page').then((m) => m.AdminPage) },
  { path: 'ajustes', title: 'Ajustes · Ogacount', loadComponent: () => import('./pages/settings.page').then((m) => m.SettingsPage) },
  { path: 'nuevo', title: 'Grupo nuevo · Ogacount', canActivate: [userGuard], loadComponent: () => import('./pages/new-group.page').then((m) => m.NewGroupPage) },
  { path: 'nuevo/tricount', title: 'Traer de Tricount · Ogacount', canActivate: [userGuard], loadComponent: () => import('./pages/tricount.page').then((m) => m.TricountPage) },
  { path: 'g/:group/tricount', title: 'Traer de Tricount · Ogacount', canActivate: [userGuard, insideGuard], loadComponent: () => import('./pages/tricount.page').then((m) => m.TricountPage) },
  { path: 'g/:group/ajustes', title: 'Ajustes del grupo · Ogacount', canActivate: [insideGuard], loadComponent: () => import('./pages/group-settings.page').then((m) => m.GroupSettingsPage) },
  { path: 'g/:group/ticket/:expense', title: 'Ticket · Ogacount', canActivate: [insideGuard], loadComponent: () => import('./pages/ticket.page').then((m) => m.TicketPage) },
  { path: 'g/:group/gasto/nuevo', title: 'Gasto nuevo · Ogacount', canActivate: [insideGuard], loadComponent: () => import('./pages/expense.page').then((m) => m.ExpensePage) },
  { path: 'g/:group/gasto/:expense', title: 'Gasto · Ogacount', canActivate: [insideGuard], loadComponent: () => import('./pages/expense.page').then((m) => m.ExpensePage) },
  { path: 'g/:group/repetidos', title: 'Lo que se repite · Ogacount', canActivate: [insideGuard], loadComponent: () => import('./pages/repeats.page').then((m) => m.RepeatsPage) },
  { path: 'g/:group/repetido/:repeat', title: 'Lo que se repite · Ogacount', canActivate: [insideGuard], loadComponent: () => import('./pages/expense.page').then((m) => m.ExpensePage) },
  { path: 'g/:group/saldos', title: 'Saldos · Ogacount', canActivate: [insideGuard], loadComponent: () => import('./pages/balances.page').then((m) => m.BalancesPage) },
  { path: 'g/:group/saldos/:member', title: 'Saldo · Ogacount', canActivate: [insideGuard], loadComponent: () => import('./pages/why.page').then((m) => m.WhyPage) },
  { path: 'g/:group/estadisticas', title: 'En qué se va · Ogacount', canActivate: [insideGuard], loadComponent: () => import('./pages/stats.page').then((m) => m.StatsPage) },
  { path: 'g/:group/historial', title: 'Historial · Ogacount', canActivate: [insideGuard], loadComponent: () => import('./pages/history.page').then((m) => m.HistoryPage) },
  { path: 'g/:group', title: 'Grupo · Ogacount', loadComponent: () => import('./pages/group.page').then((m) => m.GroupPage) },
  { path: '**', redirectTo: '' },
];
