import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { applyTheme } from './lib/themes';
import { openDatabase } from './data/db';
import { bookingsRepo, clinicRepo, noShowRepo, notificationsRepo, patientNotifsRepo, permissionsRepo } from './data/repo';
import { notifyNow, syncReminders } from './lib/device-notify';
import { flushOutbox } from './lib/sheet-sync';
import { startAutoSync } from './lib/sync';
import { databaseFile } from './data/db';
import { backupsRepo } from './data/backups';
import { clearSession, currentSession, type Session } from './auth';
import { navigate, segments, useRoute } from './router';
import { IS_PATIENT_APP } from './lib/variant';
import { Sheet, ToastProvider, useToast } from './ui/components';
import { Icon, type IconName } from './ui/icons';
import type { Clinic } from './data/types';
import { ar } from './lib/format';
import { DEFAULT_PERMS, allows, pageOfRoute, type PageId, type Perm, type PermAction, type PermRole } from './lib/permissions';
import { LoginPage } from './pages/login';
import { LockScreen } from './pages/lock';
import { hasPasscode } from './lib/passcode';
import { SetupPage } from './pages/setup';
import { DashboardPage } from './pages/dashboard';
import { TodayPage, QueuePage } from './pages/agenda';
import { PatientsPage, PatientFilePage } from './pages/patients';
import { BookingPage, PassPage } from './pages/booking';
import { DoctorsPage, TeamPage } from './pages/team';
import { SettingsPage, HoursPage, ClinicInfoPage, BookingSettingsPage, BackupPage, LogPage, SharedDbPage, SheetSettingsPage, PasscodePage, BookingQrPage } from './pages/settings';
import { PrintDayPage } from './pages/print-day';
import { RevenuePage } from './pages/revenue';
import { ClosePage } from './pages/close';
import { PortalPage } from './pages/portal';
import { AccountPage } from './pages/account';
import { ScanPage } from './pages/scan';
import { UpcomingPage } from './pages/upcoming';
import { MySchedulePage } from './pages/my-schedule';
import { PermissionsPage } from './pages/permissions';

export interface AppState {
  session: Session;
  clinic: Clinic;
  canSeeMoney: boolean;
  canEditPrices: boolean;
  isDoctor: boolean;
  can: (page: PageId, action?: PermAction) => boolean;
  refreshClinic: () => Promise<void>;
  refreshPermissions: () => Promise<void>;
  signOut: () => void;
  openBell: () => void;
}

const AppContext = createContext<AppState | null>(null);

export function useApp(): AppState {
  const value = useContext(AppContext);
  if (!value) throw new Error('AppContext missing');
  return value;
}

/** For the screens a guest can open before signing in (booking and the pass). */
export function useAppOptional(): AppState | null {
  return useContext(AppContext);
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
  const session = currentSession();
  const patientId = session?.role === 'patient' ? session.patientId : null;
  useEffect(() => {
    let alive = true;
    const read = () => (patientId
      ? patientNotifsRepo.unreadCount(patientId)
      : notificationsRepo.unreadCount());
    read().then((n) => { if (alive) setCount(n); });
    const timer = setInterval(() => { read().then((n) => { if (alive) setCount(n); }); }, 4000);
    return () => { alive = false; clearInterval(timer); };
  }, [patientId]);
  return (
    <button className="icon-btn" onClick={onClick} aria-label="التنبيهات">
      <Icon name="bell" size={18} />
      {count > 0 ? <span className="bell-count">{ar(count)}</span> : null}
    </button>
  );
}

/** The first page this role is still allowed to open. */
function homeFor(role: Session['role'], perms: Record<PageId, Perm>): string {
  if (role === 'patient' || IS_PATIENT_APP) return '/portal';
  const order: Array<[PageId, string]> = role === 'secretary'
    ? [['today', '/today'], ['queue', '/queue'], ['patients', '/patients'], ['booking', '/booking']]
    : [['dashboard', '/dashboard'], ['today', '/today'], ['queue', '/queue'], ['patients', '/patients'], ['revenue', '/revenue'], ['settings', '/settings']];
  for (const [page, path] of order) if (allows(perms, page, 'view')) return path;
  return '/login';
}

function allowed(role: Session['role'], route: string, perms: Record<PageId, Perm>): boolean {
  const [head] = segments(route);
  // نسخة المريضة: مفيش أي شاشة من شاشات العيادة، حتى لو حد كتب اللينك بإيده
  if (IS_PATIENT_APP) return ['portal', 'pass', 'booking', 'account', 'login'].includes(head ?? '');
  if (role === 'patient') return ['portal', 'pass', 'booking', 'account'].includes(head ?? '');
  return allows(perms, pageOfRoute(head ?? 'dashboard'), 'view');
}

/**
 * A woman without an account can book from the portal and keep her pass, then
 * pick up her login from the clinic on WhatsApp.
 */
function guestRoute(route: string): ReactNode | null {
  const parts = segments(route);
  const head = parts[0] ?? '';
  if (head === 'guest') return <BookingPage guest />;
  if (head === 'pass') return <PassPage id={Number(parts[1] ?? 0)} guest />;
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
    case 'booking': return <BookingPage patient={Number(parts[1] ?? 0) || undefined} />;
    case 'pass': return <PassPage id={id} />;
    case 'doctors': return <DoctorsPage />;
    case 'team': return <TeamPage />;
    case 'settings': return <SettingsPage />;
    case 'settings-hours': return <HoursPage />;
    case 'settings-clinic': return <ClinicInfoPage />;
    case 'settings-booking': return <BookingSettingsPage />;
    case 'settings-backup': return <BackupPage />;
    case 'settings-log': return <LogPage />;
    case 'settings-shared': return <SharedDbPage />;
    case 'settings-lock': return <PasscodePage />;
    case 'settings-qr': return <BookingQrPage />;
    case 'settings-sheet': return <SheetSettingsPage />;
    case 'revenue': return <RevenuePage />;
    case 'close': return <ClosePage />;
    case 'portal': return <PortalPage />;
    case 'account': return <AccountPage />;
    case 'permissions': return <PermissionsPage />;
    case 'scan': return <ScanPage />;
    case 'upcoming': return <UpcomingPage />;
    case 'my-schedule': return <MySchedulePage />;
    case 'print-day': return <PrintDayPage date={parts[1]} />;
    default: return <DashboardPage />;
  }
}

function BellSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [items, setItems] = useState<Array<{ id: number; at: string; kind: string; title: string; body: string; is_read: number }>>([]);
  const session = currentSession();
  const patientId = session?.role === 'patient' ? session.patientId : null;
  useEffect(() => {
    if (!open) return;
    if (patientId) {
      patientNotifsRepo.sync(patientId)
        .then(() => patientNotifsRepo.list(patientId))
        .then(setItems);
      patientNotifsRepo.markAllRead(patientId);
    } else {
      notificationsRepo.list().then(setItems);
      notificationsRepo.markAllRead();
    }
  }, [open, patientId]);
  return (
    <Sheet open={open} onClose={onClose} title="التنبيهات">
      {items.length === 0 ? <p className="muted center">لا توجد تنبيهات</p> : null}
      <div className="stack">
        {items.map((item) => (
          <div key={item.id} className="card tight" style={{ background: item.is_read ? '#fff' : '#fff4f8' }}>
            <div className="row-between">
              <span className="bold">{item.title}</span>
              <span className="muted tiny" dir="ltr">{new Date(item.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: true })}</span>
            </div>
            {item.body ? <div className="muted small">{item.body}</div> : null}
          </div>
        ))}
      </div>
    </Sheet>
  );
}

/**
 * شريط التنقل السفلي للفريق: أربع تابات، وكل تاب بيظهر بس لو الحساب عنده صلاحية
 * الصفحة دي من شاشة الصلاحيات — مش قائمة ثابتة في الكود.
 */
const NAV_TABS: Array<{ page: PageId; path: string; label: string; icon: IconName }> = [
  { page: 'dashboard', path: '/dashboard', label: 'الرئيسية', icon: 'home' },
  { page: 'today', path: '/today', label: 'مواعيد اليوم', icon: 'calendar' },
  { page: 'upcoming', path: '/upcoming', label: 'المواعيد القادمة', icon: 'clock' },
  { page: 'patients', path: '/patients', label: 'المرضى', icon: 'users' },
];

function StaffNav({ route, perms }: { route: string; perms: Record<PageId, Perm> }) {
  const session = currentSession();
  if (!session || session.role === 'patient' || IS_PATIENT_APP) return null;
  const head = segments(route)[0] ?? 'dashboard';
  if (['login', 'print-day', 'pass', 'guest', 'setup'].includes(head)) return null;
  const tabs = NAV_TABS.filter((tab) => allows(perms, tab.page, 'view'));
  if (!tabs.length) return null;
  const activePage = pageOfRoute(head);
  return (
    <nav className="staff-nav" aria-label="تنقل سريع">
      {tabs.map((tab) => (
        <button
          key={tab.path}
          className={`staff-nav-tab${activePage === tab.page ? ' active' : ''}`}
          onClick={() => navigate(tab.path)}
          aria-current={activePage === tab.page ? 'page' : undefined}
        >
          <Icon name={tab.icon} size={20} />
          <span>{tab.label}</span>
        </button>
      ))}
    </nav>
  );
}

export function App() {
  const [locked, setLocked] = useState(() => hasPasscode());
  const [ready, setReady] = useState(false);
  const [clinic, setClinic] = useState<Clinic | null>(null);
  const [session, setSession] = useState<Session | null>(currentSession());
  const [bellOpen, setBellOpen] = useState(false);
  const [perms, setPerms] = useState<Record<PageId, Perm> | null>(null);
  const route = useRoute();

  const refreshClinic = useCallback(async () => {
    setClinic(await clinicRepo.get());
  }, []);

  const permRole: PermRole = session?.role === 'secretary' ? 'secretary' : 'doctor';
  const refreshPermissions = useCallback(async () => {
    setPerms(await permissionsRepo.forRole(permRole));
  }, [permRole]);

  useEffect(() => {
    (async () => {
      await openDatabase();
      setClinic(await clinicRepo.get());
      setReady(true);
    })();
  }, []);

  useEffect(() => {
    if (!session) { setPerms(null); return; }
    refreshPermissions();
  }, [session?.userId, refreshPermissions]);

  // الشيت: بنبعت اللي في الطابور أول ما التطبيق يفتح، وبعدها كل دقيقتين
  useEffect(() => {
    if (!ready) return;
    flushOutbox().catch(() => {});
    const timer = setInterval(() => { flushOutbox().catch(() => {}); }, 120000);
    return () => clearInterval(timer);
  }, [ready]);

  // الموقع: نفس الفكرة — مزامنة أول ما يفتح وكل دقيقتين، والتطبيق شغال على الجهاز
  useEffect(() => {
    if (!ready) return;
    const stop = startAutoSync();
    return stop;
  }, [ready]);

  // الغياب بيتحسب أول ما التطبيق يفتح: اللي عدّى عليه ساعتين ولسه ما حضرش
  useEffect(() => {
    if (!ready || !session || session.role === 'patient') return;
    noShowRepo.sweep().then((rows) => {
      if (rows.length) notifyNow(9100 + rows.length, 'لم يحضر', `${rows.length} حجز عدّى ميعاده من غير حضور`);
    }).catch(() => {});
  }, [ready, session?.userId]);

  // نسخة يومية تلقائية جوه التطبيق، زي الواتس — بعد ما قاعدة البيانات تفتح.
  // The clinic's theme is applied on every page as soon as the row is loaded.
  useEffect(() => {
    applyTheme(clinic?.theme ?? undefined);
  }, [clinic?.theme]);

  useEffect(() => {
    if (!ready || !clinic) return;
    const file = databaseFile();
    if (file) backupsRepo.saveDaily(file).catch(() => undefined);
  }, [ready, clinic]);

  // حجز فاضل «قيد التنفيذ» أكتر من ساعة → تنبيه للسكرتيرة في الجرس.
  useEffect(() => {
    if (!session || session.role === 'patient') return;
    const run = () => { bookingsRepo.alertStalePending(60).catch(() => undefined); };
    run();
    const timer = window.setInterval(run, 5 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [session?.userId, session?.role]);

  // تنبيهات المريضة: تأكيد العيادة + تذكير قبل ساعتين — في الصفحة وعلى الموبايل.
  useEffect(() => {
    const patientId = session?.role === 'patient' ? session.patientId : null;
    if (!patientId) return;
    const run = async () => {
      const fresh = await patientNotifsRepo.sync(patientId);
      for (const item of fresh) await notifyNow(item.id, item.title, item.body);
      await syncReminders(patientId);
    };
    run().catch(() => undefined);
    const timer = window.setInterval(() => { run().catch(() => undefined); }, 60 * 1000);
    return () => window.clearInterval(timer);
  }, [session?.patientId, session?.role]);

  const effectivePerms: Record<PageId, Perm> | null = session ? (perms ?? DEFAULT_PERMS[permRole]) : null;

  useEffect(() => {
    if (!session || !effectivePerms) return;
    if (!allowed(session.role, route, effectivePerms)) navigate(homeFor(session.role, effectivePerms));
  }, [session, route, effectivePerms]);

  const value = useMemo<AppState | null>(() => {
    if (!session || !clinic) return null;
    const live = perms ?? DEFAULT_PERMS[permRole];
    const can = (page: PageId, action: PermAction = 'view') => allows(live, page, action);
    return {
      session,
      clinic,
      canSeeMoney: can('prices', 'view'),
      canEditPrices: can('prices', 'edit'),
      isDoctor: session.role === 'doctor',
      can,
      refreshClinic,
      refreshPermissions,
      signOut: () => {
        clearSession();
        setSession(null);
        navigate('/login');
      },
      openBell: () => setBellOpen(true),
    };
  }, [session, clinic, perms, permRole, refreshClinic, refreshPermissions]);

  if (!ready || !clinic) {
    return (
      <div className="app" style={{ display: 'grid', placeItems: 'center', minHeight: '100dvh' }}>
        <span className="muted">جارٍ تحميل البيانات…</span>
      </div>
    );
  }

  // القفل بيتعرض قبل أي حاجة: مفيش مرضى ولا مواعيد قبل الرقم السري.
  if (locked) {
    return (
      <div className="app">
        <LockScreen onOpen={() => setLocked(false)} />
      </div>
    );
  }

  const configured = clinic.name.trim().length > 0;

  return (
    <ToastProvider>
      <div className="app">
        {/* نسخة المريضة مالهاش دعوة بإعداد العيادة: بتفتح على دخول المريضة على طول */}
        {!configured && !IS_PATIENT_APP ? (
          <SetupPage clinic={clinic} onDone={async () => { await refreshClinic(); navigate('/login'); }} />
        ) : !session || !value ? (
          guestRoute(route) ?? <LoginPage clinic={clinic} onSignedIn={setSession} />
        ) : (
          <AppContext.Provider value={value}>
            <div className="app-with-nav">
              {renderRoute(route)}
            </div>
            <StaffNav route={route} perms={perms ?? DEFAULT_PERMS[permRole]} />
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
