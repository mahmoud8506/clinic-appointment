import { useEffect, useState } from 'react';
import { HeaderActions, useApp } from '../App';
import { bookingsRepo, statsRepo } from '../data/repo';
import type { BookingRow } from '../data/types';
import { navigate } from '../router';
import { Card, Header, RefBadge, SectionTitle, Stat, StatusChip } from '../ui/components';
import { Icon, type IconName } from '../ui/icons';
import { ar, clock12, longDate, money, shortDate, todayISO } from '../lib/format';
import type { PageId } from '../lib/permissions';

/** Exactly four tiles, one row — الصلاحيات lives inside الإعدادات. */
const shortcuts: Array<{ icon: IconName; label: string; to: string; tone: 'rose' | 'plum' | 'green'; page: PageId }> = [
  { icon: 'clipboard', label: 'أنواع الزيارة', to: '/doctors', tone: 'rose', page: 'doctors' },
  { icon: 'calendar', label: 'مواعيد العمل', to: '/settings-hours', tone: 'plum', page: 'settings' },
  { icon: 'settings', label: 'الإعدادات', to: '/settings', tone: 'plum', page: 'settings' },
  { icon: 'chart', label: 'إيراد العيادة', to: '/revenue', tone: 'green', page: 'revenue' },
];

export function DashboardPage() {
  const { clinic, session, canSeeMoney, can, openBell } = useApp();
  const [stats, setStats] = useState({ all: 0, arrived: 0, waiting: 0, revenue: 0, visits: 0, bookings: [] as BookingRow[] });
  const [recent, setRecent] = useState<BookingRow[]>([]);
  const today = todayISO();

  useEffect(() => {
    statsRepo.day(today).then(setStats);
    bookingsRepo.recent(4).then(setRecent);
  }, [today]);

  const firstName = clinic.doctor_name.split(' ')[0] || session.name;
  const visibleShortcuts = shortcuts.filter((item) => can(item.page, 'view'));
  const shortcutCols = Math.min(4, Math.max(1, visibleShortcuts.length));

  return (
    <div>
      <Header title="إدارة العيادة" actions={<HeaderActions />} />
      <div className="screen">
        <div style={{ padding: '4px 2px 16px' }}>
          <div style={{ fontSize: 26, fontWeight: 800 }}>أهلاً دكتور {firstName}</div>
          <div className="muted">{longDate(today)}</div>
        </div>

        <div className="grid2">
          <Stat value={ar(stats.all)} label="مواعيد اليوم" />
          <Stat value={ar(stats.arrived)} label="وصلوا العيادة" />
          {canSeeMoney ? <Stat value={money(stats.revenue)} label="إيراد اليوم" /> : <Stat value={ar(stats.visits)} label="زيارات اليوم" />}
          <Stat value={ar(stats.waiting)} label="قيد الانتظار" />
        </div>

        <SectionTitle>اختصارات</SectionTitle>
        <div className="grid2" style={{ gap: 8, gridTemplateColumns: `repeat(${shortcutCols}, 1fr)` }}>
          {visibleShortcuts.map((item) => (
            <button key={item.to} className="card clickable" onClick={() => navigate(item.to)} style={{ padding: '14px 6px' }}>
              <div style={{ display: 'grid', placeItems: 'center', gap: 8 }}>
                <span style={{
                  width: 42, height: 42, borderRadius: 15, display: 'grid', placeItems: 'center',
                  background: item.tone === 'green' ? 'var(--green-bg)' : item.tone === 'rose' ? 'var(--rose-bg)' : 'var(--plum-bg)',
                  color: item.tone === 'green' ? 'var(--green)' : item.tone === 'rose' ? 'var(--rose)' : 'var(--plum)',
                }}>
                  <Icon name={item.icon} size={21} />
                </span>
                <span className="bold" style={{ fontSize: 11.5, textAlign: 'center' }}>{item.label}</span>
              </div>
            </button>
          ))}
        </div>

        <SectionTitle action={<button className="btn-plain" onClick={() => navigate('/today')}>عرض الكل</button>}>آخر الحجوزات</SectionTitle>
        <div className="stack">
          {recent.map((booking) => (
            <Card key={booking.id} className="tight" onClick={() => navigate(`/patient/${booking.patient_id}`)}>
              <div className="row-between">
                <div className="grow">
                  <div className="row" style={{ gap: 8 }}>
                    <span className="bold">{booking.patient_name}</span>
                    <RefBadge value={booking.ref} />
                  </div>
                  <div className="muted small">{booking.visit_name} · {clock12(booking.time)} · {shortDate(booking.date)}</div>
                </div>
                <StatusChip status={booking.status} />
              </div>
            </Card>
          ))}
          {recent.length === 0 ? <Card className="center muted">لا توجد حجوزات بعد</Card> : null}
        </div>
        <div style={{ height: 12 }} />
      </div>
    </div>
  );
}
