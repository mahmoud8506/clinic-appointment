import { useEffect, useState } from 'react';
import { HeaderActions, useApp } from '../App';
import { bookingsRepo, statsRepo } from '../data/repo';
import type { BookingRow } from '../data/types';
import { navigate } from '../router';
import { Card, Header, RefBadge, SectionTitle, StatusChip } from '../ui/components';
import { Icon, type IconName } from '../ui/icons';
import { ar, clock12, longDate, shortDate, todayISO } from '../lib/format';
import type { PageId } from '../lib/permissions';

/** Four tiles, one row — أنواع الزيارة lives on the doctors page, الصلاحيات inside الإعدادات. */
const shortcuts: Array<{ icon: IconName; label: string; to: string; tone: 'rose' | 'plum' | 'green'; page: PageId }> = [
  { icon: 'clipboard', label: 'طلبات قيد التنفيذ', to: '/today?only=pending', tone: 'plum', page: 'today' },
  { icon: 'users', label: 'ملف المرضى', to: '/patients', tone: 'rose', page: 'patients' },
  { icon: 'settings', label: 'الإعدادات', to: '/settings', tone: 'plum', page: 'settings' },
  { icon: 'chart', label: 'إيراد العيادة', to: '/revenue', tone: 'green', page: 'revenue' },
  // الاتنين دول تحت الأربعة المعتمدين، من غير ما نغيّر ترتيبهم
  { icon: 'calendar', label: 'مواعيد العيادة القادمة', to: '/upcoming', tone: 'plum', page: 'upcoming' },
  { icon: 'clock', label: 'مواعيدي', to: '/my-schedule', tone: 'rose', page: 'myschedule' },
];

export function DashboardPage() {
  const { clinic, session, can } = useApp();
  const [stats, setStats] = useState<{ all: number; arrived: number; waiting: number; revenue: number; visits: number; bookings: BookingRow[]; byStatus: Record<string, number> }>({ all: 0, arrived: 0, waiting: 0, revenue: 0, visits: 0, bookings: [], byStatus: {} });
  const [recent, setRecent] = useState<BookingRow[]>([]);
  const today = todayISO();

  useEffect(() => {
    statsRepo.day(today).then(setStats);
    bookingsRepo.recent(4).then(setRecent);
  }, [today]);

  const firstName = clinic.doctor_name.split(' ')[0] || session.name;
  // نفس الخمس خانات اللي في «مواعيد اليوم»: نفس الترتيب والشكل، ومجموعهم = اليوم كله
  const pendingCell = stats.byStatus.pending ?? 0;
  const bookedCell = stats.byStatus.booked ?? 0;
  const arrivedCell = stats.byStatus.arrived ?? 0;
  const inRoomCell = stats.byStatus.in_room ?? 0;
  const doneCell = stats.byStatus.done ?? 0;
  const dayTotal = pendingCell + bookedCell + arrivedCell + inRoomCell + doneCell;
  const cells = [
    { key: 'soon', value: pendingCell, label: 'قيد التنفيذ', to: '/today?only=pending' },
    { key: 'booked', value: bookedCell, label: 'محجوز', to: '/today?only=booked' },
    { key: 'arrived', value: arrivedCell, label: 'وصلت العيادة', to: '/today?only=arrived' },
    { key: 'in_room', value: inRoomCell, label: 'في الكشف', to: '/today?only=in_room' },
    { key: 'done', value: doneCell, label: 'خلصت', to: '/today?only=done' },
  ];
  // «طلبات قيد التنفيذ» اتشالت من الاختصارات — القائمة نفسها لسه في «مواعيد اليوم»
  const visibleShortcuts = shortcuts.filter((item) => can(item.page, 'view') && item.to !== '/today?only=pending');
  const shortcutCols = Math.min(4, Math.max(1, visibleShortcuts.length));

  return (
    <div>
      <Header
        title={`أهلاً دكتور ${firstName}`}
        subtitle={`${longDate(today)}${clinic.name ? ` · ${clinic.name}` : ''}`}
        actions={<HeaderActions />}
      />
      <div className="screen">
        <div className="day-total">اليوم <b>{ar(dayTotal)}</b></div>
        <div className="ag-stats-row five">
          {cells.map((cell) => (
            <button key={cell.key} className="ag-stat" onClick={() => navigate(cell.to)}>
              <b>{ar(cell.value)}</b>
              <span>{cell.label}</span>
            </button>
          ))}
        </div>

        <SectionTitle>اختصارات</SectionTitle>
        <div className="grid2" style={{ gap: 8, gridTemplateColumns: `repeat(${Math.min(2, shortcutCols)}, 1fr)` }}>
          {visibleShortcuts.map((item) => (
            <button key={item.to} className="card clickable shortcut-tile" onClick={() => navigate(item.to)} style={{ padding: '14px 6px' }}>
              <div style={{ display: 'grid', placeItems: 'center', gap: 8 }}>
                <span style={{
                  width: 42, height: 42, borderRadius: 15, display: 'grid', placeItems: 'center',
                  background: item.tone === 'green' ? 'var(--green-bg)' : item.tone === 'rose' ? 'var(--rose-bg)' : 'var(--plum-bg)',
                  color: item.tone === 'green' ? 'var(--green)' : item.tone === 'rose' ? 'var(--rose)' : 'var(--plum)',
                }}>
                  <Icon name={item.icon} size={21} />
                </span>
                <span className="bold shortcut-label">
                  {item.label}
                  {item.to === '/today?only=pending' && (stats.byStatus.pending ?? 0) > 0
                    ? <b className="tile-badge">{ar(stats.byStatus.pending ?? 0)}</b>
                    : null}
                </span>
              </div>
            </button>
          ))}
        </div>

        <SectionTitle action={<button className="btn-plain" onClick={() => navigate('/today')}>عرض الكل</button>}>آخر الحجوزات</SectionTitle>
        <div className="ag-list">
          {recent.map((booking) => (
            <div key={booking.id} className={`ag-card st-${booking.status}`}>
              <div className="ag-side"><b>{clock12(booking.time)}</b></div>
              <button className="ag-body" onClick={() => navigate(`/patient/${booking.patient_id}`)}>
                <div className="ag-name">{booking.patient_name}</div>
                <div className="ag-type">{booking.visit_name} · {shortDate(booking.date)}</div>
                <div className="ag-tags">
                  <StatusChip status={booking.status} />
                  <RefBadge value={booking.ref} />
                </div>
              </button>
            </div>
          ))}
          {recent.length === 0 ? <Card className="center muted">لا توجد حجوزات بعد</Card> : null}
        </div>
        <div style={{ height: 12 }} />
      </div>

</div>
  );
}
