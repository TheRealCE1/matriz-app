import {
  Award,
  Briefcase,
  CalendarDays,
  ClipboardCheck,
  Factory,
  Grid3x3,
  GraduationCap,
  Handshake,
  HardHat,
  KeyRound,
  LogOut,
  Search,
  ScrollText,
  Upload,
  Users,
  type LucideIcon,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, Navigate, Outlet, useLocation, useNavigate } from 'react-router';
import { ROLE_LABEL, type Role, STAFF } from '../../../shared/schemas.ts';
import { useAuth } from '../hooks/useAuth.tsx';
import styles from '../pages/admin/admin.module.css';
import { Asistente } from './Asistente.tsx';
import { Header } from './Header.tsx';
import { Spinner } from './StateViews.tsx';
import { useToast } from './Toast.tsx';

type Section = 'habilidades' | 'competencias';

interface Tab {
  to: string;
  label: string;
  Icon: LucideIcon;
  /** Roles que ven la pestaña; sin lista, todos. */
  roles?: Role[];
  /** Matriz a la que pertenece; sin sección, aparece en las dos. */
  section?: Section;
}

const SECTIONS: { id: Section; to: string; label: string; Icon: LucideIcon }[] = [
  { id: 'habilidades', to: '/', label: 'Matriz de Habilidades', Icon: Grid3x3 },
  {
    id: 'competencias',
    to: '/competencias/indirectos',
    label: 'Matriz de Competencias',
    Icon: GraduationCap,
  },
];

const TABS: Tab[] = [
  { to: '/', label: 'Matriz', Icon: Grid3x3, roles: STAFF, section: 'habilidades' },
  {
    to: '/lineas',
    label: 'Vista por línea',
    Icon: Factory,
    roles: STAFF,
    section: 'habilidades',
  },
  {
    to: '/certificaciones',
    label: 'Certificaciones',
    Icon: Award,
    roles: STAFF,
    section: 'habilidades',
  },
  { to: '/personas', label: 'Buscar personas', Icon: Search, section: 'habilidades' },
  {
    to: '/competencias/indirectos',
    label: 'Indirectos',
    Icon: Briefcase,
    roles: STAFF,
    section: 'competencias',
  },
  {
    to: '/competencias/directos',
    label: 'Directos',
    Icon: HardHat,
    roles: STAFF,
    section: 'competencias',
  },
  {
    to: '/competencias/auditores',
    label: 'Auditores internos',
    Icon: ClipboardCheck,
    roles: STAFF,
    section: 'competencias',
  },
  {
    to: '/competencias/csr',
    label: 'CSR y adicional',
    Icon: Handshake,
    roles: STAFF,
    section: 'competencias',
  },
  {
    to: '/competencias/plan',
    label: 'Plan anual',
    Icon: CalendarDays,
    roles: STAFF,
    section: 'competencias',
  },
  { to: '/admin/importar', label: 'Importar datos', Icon: Upload, roles: STAFF },
  { to: '/admin/bitacora', label: 'Bitácora', Icon: ScrollText, roles: ['admin'] },
  { to: '/admin/usuarios', label: 'Usuarios', Icon: Users, roles: ['admin'] },
  { to: '/password', label: 'Mi contraseña', Icon: KeyRound },
];

const isActive = (to: string, pathname: string) =>
  to === '/' ? pathname === '/' : pathname.startsWith(to);

/** Marco de la app: exige sesión y fuerza el cambio de contraseña temporal. */
export function Layout() {
  const { user, loading, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const notify = useToast();

  if (loading) return <Spinner label="Verificando sesión…" />;
  if (!user) {
    return (
      <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}` }} />
    );
  }
  if (user.mustChangePassword && location.pathname !== '/password') {
    return <Navigate to="/password" replace />;
  }
  const section: Section = location.pathname.startsWith('/competencias')
    ? 'competencias'
    : 'habilidades';
  const staff = STAFF.includes(user.role);

  const signOut = async () => {
    await logout();
    notify('Sesión cerrada correctamente', 'info');
    navigate('/login', { replace: true });
  };

  return (
    <>
      <a href="#contenido" className="skip-link">
        Saltar al contenido
      </a>
      <Header
        actions={
          <>
            <span className={styles.who} title={`Sesión iniciada como ${user.username}`}>
              <span className={styles.avatar} aria-hidden="true">
                {user.username.slice(0, 1)}
              </span>
              <span className={styles.whoName}>{user.username}</span>
              <span className={`${styles.role} ${styles.roleText}`}>· {ROLE_LABEL[user.role]}</span>
            </span>
            <button type="button" className="btn btn-sm" onClick={() => void signOut()}>
              <LogOut size={15} aria-hidden="true" /> Salir
            </button>
          </>
        }
      />
      {!user.mustChangePassword && (
        <div className={styles.tabsBar}>
          {staff && (
            <nav className={styles.sections} aria-label="Matrices">
              {SECTIONS.map(({ id, to, label, Icon }) => (
                <Link
                  key={id}
                  to={to}
                  className={styles.sectionLink}
                  aria-current={section === id ? 'page' : undefined}
                >
                  <Icon size={17} aria-hidden="true" /> {label}
                </Link>
              ))}
            </nav>
          )}
          <nav className={styles.tabs} aria-label="Secciones">
            {TABS.filter(
              (t) =>
                (!t.roles || t.roles.includes(user.role)) && (!t.section || t.section === section),
            ).map(({ to, label, Icon }) => {
              const active = isActive(to, location.pathname);
              return (
                <Link
                  key={to}
                  to={to}
                  className={`${styles.tab} ${active ? styles.tabActive : ''}`}
                  aria-current={active ? 'page' : undefined}
                >
                  <Icon size={16} aria-hidden="true" /> {label}
                </Link>
              );
            })}
          </nav>
        </div>
      )}
      <main id="contenido" className={styles.main} tabIndex={-1}>
        <Outlet />
      </main>
      <Asistente staff={staff} />
    </>
  );
}

/** Restringe una ruta a ciertos roles. Solo es comodidad visual: el servidor valida cada petición. */
export function RequireRole({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { user } = useAuth();
  if (user && roles.includes(user.role)) return children;
  // "Usuario" solo tiene la búsqueda; los demás regresan al inicio.
  return <Navigate to={user && STAFF.includes(user.role) ? '/' : '/personas'} replace />;
}
