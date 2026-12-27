import { bootstrapApplication } from '@angular/platform-browser';
import { PreloadAllModules, provideRouter, withComponentInputBinding, withNavigationErrorHandler, withPreloading, withRouterConfig } from '@angular/router';
import { App } from './app/app';
import { lost } from './app/core/lost';
import { routes } from './app/routes';

bootstrapApplication(App, { providers: [provideRouter(routes, withComponentInputBinding(), withPreloading(PreloadAllModules), withNavigationErrorHandler(lost), withRouterConfig({ resolveNavigationPromiseOnError: true }))] }).catch((e) => console.error(e));
