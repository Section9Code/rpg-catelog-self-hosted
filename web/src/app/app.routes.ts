import { Routes } from '@angular/router';
import { authGuard } from './services/auth.guard';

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
    path: 'library',
    title: 'Library | RPG Catalog',
    loadComponent: () => import('./pages/library-list/library-list').then((m) => m.LibraryListPage),
  },
  {
    path: 'library/:id/read',
    title: 'Read | RPG Catalog',
    loadComponent: () => import('./pages/library-reader/library-reader').then((m) => m.LibraryReaderPage),
  },
  {
    path: 'library/:id',
    title: 'Library item | RPG Catalog',
    loadComponent: () => import('./pages/library-item/library-item').then((m) => m.LibraryItemPage),
  },
  {
    path: 'admin/login',
    title: 'Log in | RPG Catalog',
    loadComponent: () => import('./pages/admin/login/login').then((m) => m.LoginPage),
  },
  {
    path: 'admin',
    canActivate: [authGuard],
    loadComponent: () => import('./pages/admin/shell/admin-shell').then((m) => m.AdminShellPage),
    children: [
      {
        path: '',
        title: 'Dashboard | RPG Catalog admin',
        loadComponent: () => import('./pages/admin/dashboard/dashboard').then((m) => m.DashboardPage),
      },
      {
        path: 'modules',
        title: 'Modules | RPG Catalog admin',
        loadComponent: () => import('./pages/admin/modules/admin-modules').then((m) => m.AdminModulesPage),
      },
      {
        path: 'modules/:id',
        title: 'Edit module | RPG Catalog admin',
        loadComponent: () => import('./pages/admin/module-editor/module-editor').then((m) => m.ModuleEditorPage),
      },
      {
        path: 'jobs',
        title: 'PDF import | RPG Catalog admin',
        loadComponent: () => import('./pages/admin/jobs/jobs').then((m) => m.JobsPage),
      },
      {
        path: 'jobs/:id',
        title: 'Import job | RPG Catalog admin',
        loadComponent: () => import('./pages/admin/job-detail/job-detail').then((m) => m.JobDetailPage),
      },
      {
        path: 'sources',
        title: 'Sources | RPG Catalog admin',
        loadComponent: () => import('./pages/admin/sources/sources').then((m) => m.SourcesPage),
      },
      {
        path: 'import',
        title: 'Import | RPG Catalog admin',
        loadComponent: () => import('./pages/admin/import/import').then((m) => m.ImportPage),
      },
    ],
  },
  {
    path: '**',
    title: 'Page not found | RPG Catalog',
    loadComponent: () => import('./pages/not-found/not-found').then((m) => m.NotFoundPage),
  },
];
