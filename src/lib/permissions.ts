/**
 * Page permissions. Every screen of the clinic app is one row here, and each row
 * carries the four switches the doctor asked for: عرض / إخفاء / إضافة / تعديل.
 * A page with عرض off (or إخفاء on) is absent from every menu and cannot be
 * opened by its URL. Prices and the extra line items (بنود) are their own row,
 * so the doctor can hand them to the secretary later without a code change.
 *
 * The defaults live here; the database only stores what the doctor changed.
 */
export type PageId =
  | 'dashboard'
  | 'today'
  | 'queue'
  | 'patients'
  | 'patient'
  | 'booking'
  | 'doctors'
  | 'revenue'
  | 'team'
  | 'settings'
  | 'permissions'
  | 'scan'
  | 'prices'
  | 'upcoming'
  | 'myschedule';

export interface PageDef {
  id: PageId;
  label: string;
  note?: string;
}

export const PAGES: PageDef[] = [
  { id: 'dashboard', label: 'لوحة الإدارة' },
  { id: 'today', label: 'مواعيد اليوم' },
  { id: 'queue', label: 'قائمة الانتظار' },
  { id: 'patients', label: 'المرضى' },
  { id: 'patient', label: 'ملف المريضة' },
  { id: 'booking', label: 'حجز موعد وكارت الحجز' },
  { id: 'doctors', label: 'أنواع الزيارة والأطباء' },
  { id: 'revenue', label: 'الإيراد والتقارير' },
  { id: 'team', label: 'حسابات الفريق' },
  { id: 'settings', label: 'الإعدادات' },
  { id: 'permissions', label: 'الصلاحيات' },
  { id: 'scan', label: 'مسح كود الكارت' },
  { id: 'prices', label: 'الأسعار والبنود', note: 'سعر كل نوع زيارة، وإضافة أو تعديل بند على الحجز' },
  { id: 'upcoming', label: 'مواعيد العيادة القادمة', note: 'كل الحجوزات القادمة وحالتها' },
  { id: 'myschedule', label: 'مواعيدي', note: 'مواعيد الطبيب الشخصية — أسبوع وشهر' },
];

export type PermRole = 'doctor' | 'secretary';

export const PERM_ROLES: Array<{ id: PermRole; label: string }> = [
  { id: 'doctor', label: 'الطبيب' },
  { id: 'secretary', label: 'السكرتيرة' },
];

export interface Perm {
  view: number;
  hide: number;
  add: number;
  edit: number;
}

export type PermAction = keyof Perm;

const everyPage = (): Record<PageId, Perm> => {
  const out = {} as Record<PageId, Perm>;
  for (const page of PAGES) out[page.id] = { view: 1, hide: 0, add: 1, edit: 1 };
  return out;
};

export const DEFAULT_PERMS: Record<PermRole, Record<PageId, Perm>> = {
  doctor: everyPage(),
  secretary: {
    dashboard: { view: 0, hide: 1, add: 0, edit: 0 },
    today: { view: 1, hide: 0, add: 1, edit: 1 },
    queue: { view: 1, hide: 0, add: 0, edit: 1 },
    patients: { view: 1, hide: 0, add: 1, edit: 1 },
    patient: { view: 1, hide: 0, add: 0, edit: 0 },
    booking: { view: 1, hide: 0, add: 1, edit: 0 },
    doctors: { view: 0, hide: 1, add: 0, edit: 0 },
    revenue: { view: 0, hide: 1, add: 0, edit: 0 },
    team: { view: 0, hide: 1, add: 0, edit: 0 },
    settings: { view: 0, hide: 1, add: 0, edit: 0 },
    permissions: { view: 0, hide: 1, add: 0, edit: 0 },
    scan: { view: 1, hide: 0, add: 1, edit: 0 },
    prices: { view: 0, hide: 1, add: 0, edit: 0 },
    upcoming: { view: 1, hide: 0, add: 0, edit: 0 },
    myschedule: { view: 0, hide: 1, add: 0, edit: 0 },
  },
};

/** The page a route belongs to, so a hidden page can be refused by URL too. */
export function pageOfRoute(head: string): PageId {
  switch (head) {
    case 'today':
      return 'today';
    case 'queue':
      return 'queue';
    case 'patients':
      return 'patients';
    case 'patient':
      return 'patient';
    case 'booking':
    case 'pass':
      return 'booking';
    case 'doctors':
      return 'doctors';
    case 'team':
      return 'team';
    case 'revenue':
      return 'revenue';
    case 'close':
      return 'today';
    case 'permissions':
      return 'permissions';
    case 'scan':
      return 'scan';
    case 'upcoming':
      return 'upcoming';
    case 'print-day':
      return 'today';
    case 'my-schedule':
      return 'myschedule';
    case 'settings':
    case 'settings-hours':
    case 'settings-clinic':
    case 'settings-booking':
    case 'settings-backup':
    case 'settings-log':
      return 'settings';
    default:
      return 'dashboard';
  }
}

/** The doctor must always keep the keys to this page. */
export const LOCKED_PAGE: PageId = 'permissions';

export function allows(perms: Record<PageId, Perm>, page: PageId, action: PermAction = 'view'): boolean {
  const row = perms[page];
  if (!row) return false;
  if (action === 'view') return row.view === 1 && row.hide === 0;
  return row[action] === 1;
}
