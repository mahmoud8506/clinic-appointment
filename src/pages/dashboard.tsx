import { useEffect, useState } from 'react';
import { HeaderActions, useApp } from '../App';
import { bookingsRepo, statsRepo } from '../data/repo';
import type { BookingRow } from '../data/types';
import { navigate } from '../router';
import { Card, Header, RefBadge, SectionTitle, StatusChip } from '../ui/components';
import { Icon, type IconName } from '../ui/icons';
import { ar, clock12, longDate, money, shortDate, todayISO } from '../lib/format';
import type { PageId } from '../lib/permissions';

/** Four tiles, one row — أنواع الزيارة lives on the doctors page, الصلاحيات inside الإعدادات. */
const shortcuts: Array<{ icon: IconName; label: string; to: string; tone: 'rose' | 'plum' | 'green'; page: PageId }> = [
  { icon: 'calendar', label: 'مواعيد العمل', to: '/settings-hours', tone: 'plum', page: 'settings' },
  { icon: 'users', label: 'ملف المرضى', to: '/patients', tone: 'rose', page: 'patients' },
  { icon: 'settings', label: 'الإعدادات', to: '/settings', tone: 'plum', page: 'settings' },
  { icon: 'chart', label: 'إيراد العيادة', to: '/revenue', tone: 'green', page: 'revenue' },
];

export function DashboardPage() {
  const { clinic, session, canSeeMoney, can, openBell } = useApp();
  const [stats, setStats] = useState<{ all: number; arrived: number; waiting: number; revenue: number; visits: number; bookings: BookingRow[] }>({ all: 0, arrived: 0, waiting: 0, revenue: 0, visits: 0, bookings: [] });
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
      <Header
        title="إدارة العيادة"
        subtitle={`${longDate(today)}${clinic.name ? ` · ${clinic.name}` : ''}`}
        actions={<HeaderActions />}
        stats={[
          { value: ar(stats.all), label: 'مواعيد اليوم', onClick: () => navigate('/today') },
          { value: ar(stats.arrived), label: 'وصلوا العيادة', onClick: () => navigate('/today?only=arrived') },
          { value: ar(stats.waiting), label: 'في الانتظار', onClick: () => navigate('/today?only=waiting') },
          ...(canSeeMoney ? [{ value: money(stats.revenue), label: 'إيراد اليوم', small: true, onClick: () => navigate('/revenue') }] : []),
        ]}
      />
      <div className="screen fab-space">
        <div style={{ padding: '4px 2px 16px' }}>
          <div style={{ fontSize: 24, fontWeight: 800 }}>أهلاً دكتور {firstName}</div>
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

      <button className="fab fab-scan fab-square" onClick={() => navigate('/scan')} aria-label="مسح الكود" title="مسح الكود">
        <Icon name="qr" size={18} />
      </button>
      <button className="fab" onClick={() => navigate('/booking')}>
        <Icon name="plus" size={18} /> حجز موعد
      </button>
    </div>
  );
}
