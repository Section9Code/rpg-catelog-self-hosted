import { routes } from './app.routes';

describe('routes', () => {
  it('lazy loads every page', () => {
    const all = routes.flatMap((r) => [r, ...(r.children ?? [])]);
    for (const r of all) expect(r.loadComponent, r.path).toBeTypeOf('function');
  });

  it('guards the admin area but not the login page', () => {
    expect(routes.find((r) => r.path === 'admin')?.canActivate).toHaveLength(1);
    expect(routes.find((r) => r.path === 'admin/login')?.canActivate).toBeUndefined();
  });
});
