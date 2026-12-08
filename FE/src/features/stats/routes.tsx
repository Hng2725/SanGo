import type { RouteObject } from 'react-router';

export const statsRoutes: RouteObject[] = [
  {
    path: 'revenue',
    lazy: () => import('./pages/OwnerRevenuePage').then((module) => ({ Component: module.default })),
  },
];
