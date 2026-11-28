import { Routes } from '@angular/router';

/**
 * App routes. Every page is lazy loaded.
 */
export const routes: Routes = [
  { path: '', title: 'RPG Catalog', loadComponent: () => import('./pages/home/home').then((m) => m.HomePage) },
  {
    path: 'modules',
    title: 'Browse modules | RPG Catalog',
    loadComponent: () => import('./pages/module-list/module-list').then((m) => m.ModuleListPage),
  },
  {
    path: 'modules/:id',
    title: 'Module | RPG Catalog',
    loadComponent: () => import('./pages/module-detail/module-detail').then((m) => m.ModuleDetailPage),
  },
  {
    path: '**',
    title: 'Page not found | RPG Catalog',
    loadComponent: () => import('./pages/not-found/not-found').then((m) => m.NotFoundPage),
  },
];
