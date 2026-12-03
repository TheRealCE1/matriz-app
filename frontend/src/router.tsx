import type { ReactNode } from 'react';
import { createBrowserRouter, Outlet } from 'react-router';
import { type Role, STAFF } from '../../shared/schemas.ts';
import { Layout, RequireRole } from './components/Layout.tsx';
import { EmptyState } from './components/StateViews.tsx';
import { AuthProvider } from './hooks/useAuth.tsx';
import { AuditPage } from './pages/admin/AuditPage.tsx';
import { ChangePasswordPage } from './pages/admin/ChangePasswordPage.tsx';
import { ImportPage } from './pages/admin/ImportPage.tsx';
import { LoginPage } from './pages/admin/LoginPage.tsx';
import { UsersPage } from './pages/admin/UsersPage.tsx';
import { LinesPage } from './pages/LinesPage.tsx';
import { CertificationsPage } from './pages/CertificationsPage.tsx';
import { MatrixPage } from './pages/MatrixPage.tsx';
import { NewCertificationPage } from './pages/NewCertificationPage.tsx';
import { PersonPage } from './pages/PersonPage.tsx';
import { SearchPage } from './pages/SearchPage.tsx';

/** Subpath donde está montada la app, tomado de <base href> (p. ej. "/matriz"). */
const basename = new URL(document.baseURI).pathname.replace(/\/$/, '') || '/';

const only = (roles: Role[], page: ReactNode) => <RequireRole roles={roles}>{page}</RequireRole>;

export const router = createBrowserRouter(
  [
    {
      element: (
        <AuthProvider>
          <Outlet />
        </AuthProvider>
      ),
      children: [
        { path: 'login', element: <LoginPage /> },
        {
          element: <Layout />,
          children: [
            { index: true, element: only(STAFF, <MatrixPage />) },
            { path: 'lineas', element: only(STAFF, <LinesPage />) },
            { path: 'certificaciones', element: only(STAFF, <CertificationsPage />) },
            {
              path: 'certificaciones/nueva',
              element: only(STAFF, <NewCertificationPage />),
            },
            { path: 'personas', element: <SearchPage /> },
            { path: 'personas/:id', element: <PersonPage /> },
            { path: 'password', element: <ChangePasswordPage /> },
            { path: 'admin/importar', element: only(STAFF, <ImportPage />) },
            { path: 'admin/bitacora', element: only(['admin'], <AuditPage />) },
            { path: 'admin/usuarios', element: only(['admin'], <UsersPage />) },
            { path: '*', element: <EmptyState title="Página no encontrada" /> },
          ],
        },
      ],
    },
  ],
  { basename },
);
