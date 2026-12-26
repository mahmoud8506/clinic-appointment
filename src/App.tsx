import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { openDatabase } from './data/db';
import { clinicRepo, notificationsRepo } from './data/repo';
import { clearSession, currentSession, type Session } from './auth';
import { navigate, segments, useRoute } from './router';
import { Sheet, ToastProvider, useToast } from './ui/components';
import { Icon } from './ui/icons';
import type { Clinic } from './data/types';
import { ar } from './lib/format';
import { LoginPage } from './pages/login';
import { SetupPage } from './pages/setup';
import { DashboardPage } from './pages/dashboard';
import { TodayPage, QueuePage } from './pages/agenda';
import { PatientsPage, PatientFilePage } from './pages/patients';
import { BookingPage, PassPage } from './pages/booking';
import { DoctorsPage, TeamPage } from './pages/team';
import { SettingsPage, HoursPage, ClinicInfoPage, BookingSettingsPage, BackupPage, LogPage } from './pages/settings';
import { RevenuePage } from './pages/revenue';
import { PortalPage } from './pages/portal';

export interface AppState {
  session: Session;
  clinic: Clinic;
  canSeeMoney: boolean;
  isDoctor: boolean;
  refreshClinic: () => Promise<void>;
  signOut: () => void;
  openBell: () => void;
}

const AppContext = createContext<AppState | null>(null);

export function useAppOptional(): AppState | null {
  return useContext(AppContext);
}

export function useApp(): AppState {
  const value = useContext(AppContext);
  if (!value) throw new Error('AppContext missing');
  return value;
}

/** Bell + logout, the two icons every clinic screen carries. */
export function HeaderActions() {
  const { openBell, signOut, session } = useApp();
  return (
    <>
      <BellButton onClick={openBell} />
      <button className="icon-btn plum" onClick={signOut} aria-label="خروج">
        <Icon name="logout" size={18} />
      </button>
      <span className="hidden">{session.role}</span>
    </>
  );
}

function BellButton({ onClick }: { onClick: () => void }) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    let alive = true;
    notificationsRepo.unreadCount().then((n) => { if (alive) setCount(n); });
    const timer = setInterval(() => {
      notificationsRepo.unreadCount().then((n) => { if (alive) setCount(n); });
    }, 4000);
    return () => { alive = false; clearInterval(timer); };
  }, []);
  return (
    <button className="icon-btn" onClick={onClick} aria-label="التنبيهات">
      <Icon name="bell" size={18} />
      {count > 0 ? <span className="bell-count">{ar(count)}</span> : null}
    </button>
  );
}

function homeFor(role: Session['role']): string {
  if (role === 'patient') return '/portal';
  if (role === 'secretary') return '/today';
  return '/dashboard';
}

function allowed(role: Session['role'], route: string): boolean {
  const [head] = segments(route);
  if (role === 'patient') return ['portal', 'pass', 'booking'].includes(head ?? '');
  if (role === 'secretary') {
    return ['today', 'queue', 'patients', 'patient', 'booking', 'pass'].includes(head ?? '');
  }
  return true;
}

function guestRoute(route: string): ReactNode | null {
  const parts = segments(route);
  const head = parts[0] ?? "";
  if (head === "guest") return <BookingPage guest />;
  if (head === "pass") return <PassPage id={Number(parts[1] ?? 0)} guest />;
  return null;
}

function renderRoute(route: string): ReactNode {
  const parts = segments(route);
  const head = parts[0] ?? 'dashboard';
  const id = Number(parts[1] ?? 0);
  switch (head) {
    case 'dashboard': return <DashboardPage />;
    case 'today': return <TodayPage />;
    case 'queue': return <QueuePage />;
    case 'patients': return <PatientsPage />;
    case 'patient': return <PatientFilePage id={id} />;
    case 'booking': return <BookingPage />;
    case 'pass': return <PassPage id={id} />;
    case 'doctors': return <DoctorsPage />;
    case 'team': return <TeamPage />;
    case 'settings': return <SettingsPage />;
    case 'settings-hours': return <HoursPage />;
    case 'settings-clinic': return <ClinicInfoPage />;
    case 'settings-booking': return <BookingSettingsPage />;
    case 'settings-backup': return <BackupPage />;
    case 'settings-log': return <LogPage />;
    case 'revenue': return <RevenuePage />;
    case 'portal': return <PortalPage />;
    default: return <DashboardPage />;
  }
}

function BellSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [items, setItems] = useState<Array<{ id: number; at: string; kind: string; title: string; body: string; is_read: number }>>([]);
  useEffect(() => {
    if (!open) return;
    notificationsRepo.list().then(setItems);
    notificationsRepo.markAllRead();
  }, [open]);
  return (
    <Sheet open={open} onClose={onClose} title="التنبيهات">
      {items.length === 0 ? <p className="muted center">لا توجد تنبيهات</p> : null}
      <div className="stack">
        {items.map((item) => (
          <div key={item.id} className="card tight" style={{ background: item.is_read ? '#fff' : '#fff4f8' }}>
            <div className="row-between">
              <span className="bold">{item.title}</span>
              <span className="muted tiny">{new Date(item.at).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })}</span>
            </div>
            {item.body ? <div className="muted small">{item.body}</div> : null}
          </div>
        ))}
      </div>
    </Sheet>
  );
}

export function App() {
  const [ready, setReady] = useState(false);
  const [clinic, setClinic] = useState<Clinic | null>(null);
  const [session, setSession] = useState<Session | null>(currentSession());
  const [bellOpen, setBellOpen] = useState(false);
  const route = useRoute();

  const refreshClinic = useCallback(async () => {
    setClinic(await clinicRepo.get());
  }, []);

  useEffect(() => {
    (async () => {
      await openDatabase();
      setClinic(await clinicRepo.get());
      setReady(true);
    })();
  }, []);

  useEffect(() => {
    if (!session) return;
    if (!allowed(session.role, route)) navigate(homeFor(session.role));
  }, [session, route]);

  const value = useMemo<AppState | null>(() => {
    if (!session || !clinic) return null;
    return {
      session,
      clinic,
      canSeeMoney: session.role !== 'secretary',
      isDoctor: session.role === 'doctor',
      refreshClinic,
      signOut: () => {
        clearSession();
        setSession(null);
        navigate('/login');
      },
      openBell: () => setBellOpen(true),
    };
  }, [session, clinic, refreshClinic]);

  if (!ready || !clinic) {
    return (
      <div className="app" style={{ display: 'grid', placeItems: 'center', minHeight: '100dvh' }}>
        <span className="muted">جارٍ تحميل البيانات…</span>
      </div>
    );
  }

  const configured = clinic.name.trim().length > 0;

  return (
    <ToastProvider>
      <div className="app">
        {!configured ? (
          <SetupPage clinic={clinic} onDone={async () => { await refreshClinic(); navigate('/login'); }} />
        ) : !session || !value ? (
          guestRoute(route) ?? <LoginPage clinic={clinic} onSignedIn={setSession} />
        ) : (
          <AppContext.Provider value={value}>
            {renderRoute(route)}
            <BellSheet open={bellOpen} onClose={() => setBellOpen(false)} />
          </AppContext.Provider>
        )}
      </div>
    </ToastProvider>
  );
}

export function useToastSafe() {
  return useToast();
}
