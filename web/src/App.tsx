import { useEffect, useMemo, useState } from 'react';
import { applyTheme } from './lib/themes';
import { call, getToken, staffLogout, useSyncState } from './lib/sheet';
import Login from './pages/Login';
import Home from './pages/Home';
import Appointments from './pages/Appointments';
import WorkHours from './pages/WorkHours';
import Waiting from './pages/Waiting';
import { SITE_NAME, displayName, pageTitle } from './lib/site';

export interface ClinicInfo {
  name?: string;
  doctor_name?: string;
  specialty?: string;
  phone?: string;
  address?: string;
  theme?: string;
  exam_minutes?: number;
  slot_capacity?: number;
}

export interface Session {
  role: 'admin' | 'secretary' | 'doctor';
  name: string;
  permissions?: string[];
}

const SESSION_KEY = 'clinic.web.session';

function readSession(): Session | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
}

const PAGES: Array<{ path: string; label: string; permission?: string }> = [
  { path: '/', label: 'الرئيسية' },
  { path: '/appointments', label: 'المواعيد' },
  { path: '/waiting', label: 'قائمة الانتظار' },
  { path: '/patients', label: 'المرضى' },
  { path: '/payments', label: 'الدفع' },
  { path: '/close', label: 'التقفيل' },
  { path: '/reports', label: 'التقارير' },
  { path: '/settings', label: 'الإعدادات', permission: 'settings' },
];

function currentPath(): string {
  const hash = window.location.hash.replace(/^#/, '');
  return hash || '/';
}

export default function App() {
  const [path, setPath] = useState(currentPath);
  const [session, setSession] = useState<Session | null>(readSession);
  const [clinic, setClinic] = useState<ClinicInfo | null>(null);
  const sync = useSyncState();

  useEffect(() => {
    const onHash = () => setPath(currentPath());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // The clinic's own theme is what colours every screen; without it the
  // burgundy default in themes.ts stands.
  useEffect(() => {
    if (!session) return;
    let alive = true;
    call<{ ok: true; clinic: ClinicInfo }>('clinicInfo', {}, { ttl: 600, cacheKey: 'clinic' })
      .then((result) => {
        if (!alive) return;
        setClinic(result.clinic);
        applyTheme(result.clinic?.theme ?? undefined);
        document.title = pageTitle(result.clinic?.name);
      })
      .catch(() => {
        if (alive) applyTheme(undefined);
      });
    return () => {
      alive = false;
    };
  }, [session]);

  const onSignedIn = (next: Session) => {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(next));
    setSession(next);
    window.location.hash = '/';
  };

  const signOut = () => {
    staffLogout();
    sessionStorage.removeItem(SESSION_KEY);
    setSession(null);
  };

  const nav = useMemo(() => {
    if (!session) return [];
    const allowed = session.permissions ?? [];
    return PAGES.filter((page) => !page.permission || session.role === 'admin' || allowed.includes(page.permission));
  }, [session]);

  document.title = pageTitle(clinic?.name);
  if (!session || !getToken()) return <Login onSignedIn={onSignedIn} />;

  const page = (() => {
    switch (path) {
      case '/':
        return <Home clinic={clinic} />;
      case '/appointments':
        return <Appointments />;
      case '/waiting':
        return <Waiting />;
      case '/settings':
        return <WorkHours />;
      default:
        return (
          <div className="panel">
            <div className="who-name">الصفحة دي لسه بتتبني</div>
            <div className="meta">هتيجي في نفس الباتش — الصفحات بتتبني واحدة واحدة.</div>
          </div>
        );
    }
  })();

  return (
    <div className="shell">
      {sync.loading > 0 && <div className="bar" />}
      <aside className="side">
        <div className="brand">
          <div className="logo">ع</div>
          <div>
            <div className="bn">{displayName(clinic?.name)}</div>
            <div className="bs">{clinic?.specialty ?? SITE_NAME}</div>
          </div>
        </div>
        {nav.map((item) => (
          <a key={item.path} href={`#${item.path}`} className={path === item.path ? 'on' : ''}>
            {item.label}
          </a>
        ))}
        <div className="spacer" />
        <div className="who">{session.name}</div>
        <button className="side-link" onClick={signOut} style={{ textAlign: 'right', padding: '8px 10px', fontSize: 13, color: 'var(--muted)' }}>
          خروج
        </button>
      </aside>
      <main className="main">
        <div className="head">
          <div>
            <h1>{nav.find((item) => item.path === path)?.label ?? 'الصفحة'}</h1>
            <div className="sub">{clinic?.doctor_name ?? ''}</div>
          </div>
          <SyncBadge />
        </div>
        {page}
      </main>
    </div>
  );
}

export function SyncBadge() {
  const sync = useSyncState();
  if (sync.error) return <span className="badge err">{sync.error}</span>;
  if (sync.loading > 0) return <span className="badge wait">بيقرأ من الشيت…</span>;
  if (!sync.lastSyncAt) return <span className="badge wait">لسه ما اتزامنش</span>;
  const time = new Date(sync.lastSyncAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: true });
  return <span className="badge">آخر مزامنة {time}</span>;
}
