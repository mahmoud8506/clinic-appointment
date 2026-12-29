import { useEffect, useState } from 'react';
import { HeaderActions, useApp } from '../App';
import { revenueRepo } from '../data/repo';
import { getDriver } from '../data/db';
import { openWhatsApp } from '../lib/whatsapp-open';
import { navigate } from '../router';
import { Button, Card, Chip, Field, Header, SectionTitle, Tabs, useToast } from '../ui/components';
import { InvoiceSheet } from '../ui/invoice';
import type { VisitRow } from '../data/types';
import { Icon } from '../ui/icons';
import { MONTHS, addDays, ar, isoOf, longDate, money, parseISO, todayISO } from '../lib/format';
import { startOfWeek } from '../ui/day-strip';
import { downloadFile } from '../lib/image';

type Summary = { total: number; collected: number; billed: number; remaining: number; count: number; average: number; byType: Array<{ name: string; total: number; count: number }>; visits: VisitRow[] };

export function RevenuePage() {
  const { canSeeMoney, clinic } = useApp();
  const today = todayISO();
  const [tab, setTab] = useState<'day' | 'week' | 'month' | 'custom'>('month');
  const [summary, setSummary] = useState<Summary>({ total: 0, collected: 0, billed: 0, remaining: 0, count: 0, average: 0, byType: [], visits: [] });
  const [invoice, setInvoice] = useState<VisitRow | null>(null);
  const [previous, setPrevious] = useState<{ total: number; count: number }>({ total: 0, count: 0 });
  const [from, setFrom] = useState(isoOf(new Date(parseISO(today).getFullYear(), parseISO(today).getMonth(), 1)));
  const [to, setTo] = useState(today);
  const toast = useToast();

  useEffect(() => {
    (async () => {
      const now = parseISO(today);
      if (tab === 'day') {
        const day = await revenueRepo.summary(today, today);
        const yesterdayIso = isoOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
        const yesterday = await revenueRepo.summary(yesterdayIso, yesterdayIso);
        setSummary(day);
        setPrevious({ total: yesterday.total, count: yesterday.count });
      } else if (tab === 'week') {
        const weekStart = startOfWeek(today);
        const weekEnd = addDays(weekStart, 6);
        const week = await revenueRepo.summary(weekStart, weekEnd);
        const prevStart = addDays(weekStart, -7);
        const prevWeek = await revenueRepo.summary(prevStart, addDays(prevStart, 6));
        setSummary(week);
        setPrevious({ total: prevWeek.total, count: prevWeek.count });
        setFrom(weekStart);
        setTo(weekEnd);
      } else if (tab === 'month') {
        const month = await revenueRepo.monthOf(today);
        const prevMonth = await revenueRepo.monthOf(isoOf(new Date(now.getFullYear(), now.getMonth() - 1, 15)));
        setSummary(month);
        setPrevious({ total: prevMonth.total, count: prevMonth.count });
        setFrom(isoOf(new Date(now.getFullYear(), now.getMonth(), 1)));
        setTo(today);
      } else {
        const custom = await revenueRepo.summary(from, to);
        setSummary(custom);
        setPrevious({ total: 0, count: 0 });
      }
    })();
  }, [tab, from, to, today]);

  if (!canSeeMoney) {
    return (
      <div>
        <Header title="الإيراد والتقارير" onBack actions={<HeaderActions />} />
        <div className="screen"><Card className="center muted">هذه الصفحة للطبيب فقط</Card></div>
      </div>
    );
  }

  /** تقرير الأسبوع على واتساب: رسالة جاهزة للطبيب نفسه — واتساب هو اللي يبعتها بضغطة. */
  async function weeklyOnWhatsApp() {
    if (!clinic.phone) { toast('ضيف رقم تليفون العيادة من بيانات العيادة الأول'); return; }
    const end = todayISO();
    const start = addDays(end, -6);
    const db = getDriver();
    const counts = await db.query<{ total: number; no_show: number; cancelled: number }>(
      `SELECT COUNT(*) AS total,
              SUM(CASE WHEN status = 'no_show' THEN 1 ELSE 0 END) AS no_show,
              SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END) AS cancelled
         FROM bookings WHERE date >= ? AND date <= ? AND deleted = 0`, [start, end]);
    const totals = await revenueRepo.summary(start, end);
    const rows = counts[0] ?? { total: 0, no_show: 0, cancelled: 0 };
    const text = [
      `تقرير الأسبوع — ${clinic.name || 'العيادة'}`,
      `من ${longDate(start)} إلى ${longDate(end)}`,
      `الحجوزات: ${ar(Number(rows.total ?? 0))}`,
      `لم تحضر: ${ar(Number(rows.no_show ?? 0))}`,
      `ملغية: ${ar(Number(rows.cancelled ?? 0))}`,
      `الإيراد: ${money(totals.total)}`,
      `المحصّل: ${money(totals.collected)}`,
    ].join('\n');
    openWhatsApp(clinic.phone, text);
  }

  const max = Math.max(1, ...summary.byType.map((item) => item.total));
  const change = previous.total ? Math.round(((summary.total - previous.total) / previous.total) * 100) : 0;
  const monthName = MONTHS[parseISO(today).getMonth()];
  const prevMonthName = MONTHS[(parseISO(today).getMonth() + 11) % 12];

  return (
    <div>
      <Header
        title="إيراد العيادة"
        onBack
        backTo="/dashboard"
        actions={<><button className="icon-btn plum" onClick={() => {
          const rows = [['النوع', 'عدد الزيارات', 'القيمة'], ...summary.byType.map((item) => [item.name, String(item.count), String(item.total)])];
          downloadFile('revenue.csv', '\ufeff' + rows.map((row) => row.join(',')).join('\n'), 'text/csv;charset=utf-8');
          toast('تم تصدير التقرير');
        }} aria-label="تصدير"><Icon name="download" size={18} /></button><HeaderActions /></>}
      />
      <div className="screen" style={{ paddingBottom: 0 }}>
        <Button variant="ghost" block onClick={weeklyOnWhatsApp}>تقرير الأسبوع على واتساب</Button>
      </div>
      <div className="screen">
        <Tabs
          value={tab}
          onChange={setTab}
          items={[{ value: 'day', label: 'اليوم' }, { value: 'week', label: 'الأسبوع' }, { value: 'month', label: 'الشهر' }, { value: 'custom', label: 'فترة محددة' }]}
        />

        {tab === 'custom' ? (
          <div className="row" style={{ gap: 10, marginTop: 12 }}>
            <div className="grow"><Field label="من" value={from} onChange={setFrom} type="date" /></div>
            <div className="grow"><Field label="إلى" value={to} onChange={setTo} type="date" /></div>
          </div>
        ) : null}

        <div className="stack" style={{ marginTop: 12 }}>
          <Card>
            <div className="muted small bold">الإيراد المحصّل · {tab === 'day' ? 'اليوم' : tab === 'week' ? 'الأسبوع' : tab === 'month' ? monthName : 'الفترة'}</div>
            <div style={{ fontSize: 26, fontWeight: 800, color: 'var(--rose)', margin: '4px 0 8px' }}>{money(summary.collected)}</div>
            <div className="wrap" style={{ justifyContent: 'flex-start' }}>
              <span className="chip chip-plum tiny">{ar(summary.count)} زيارة مكتملة</span>
              <span className="chip tiny">المطلوب {money(summary.billed)}</span>
              <span className={`chip tiny ${summary.remaining ? 'chip-rose' : ''}`}>الباقي {money(summary.remaining)}</span>
            </div>
          </Card>
          <Card className="tight" onClick={() => navigate('/close')} style={{ cursor: 'pointer' }}>
            <div className="row-between">
              <div>
                <div className="bold">تقفيل اليوم</div>
                <div className="muted small">عدد الحضور، عدد الغياب، والإيراد</div>
              </div>
              <Icon name="back" size={18} />
            </div>
          </Card>
        </div>

        <SectionTitle action={<button className="btn-plain" onClick={() => window.print()}>تصدير PDF</button>}>حسب نوع الزيارة · أعلى ٣</SectionTitle>
        <Card>
          {summary.byType.length === 0 ? (
            <div className="center muted">لا توجد زيارات في هذه الفترة</div>
          ) : (
            <div className="stack">
              {summary.byType.slice(0, 3).map((item, index) => (
                <div key={item.name}>
                  <div className="row-between" style={{ marginBottom: 6 }}>
                    <span className="bold">{item.name}</span>
                    <span className="bold" style={{ color: 'var(--rose)' }}>{money(item.total)}</span>
                  </div>
                  <div className="bar"><span style={{ width: `${Math.round((item.total / max) * 100)}%`, background: index === 0 ? 'var(--rose)' : index === 1 ? 'var(--plum)' : '#d98aa8' }} /></div>
                  <div className="muted tiny" style={{ textAlign: 'left' }}>{ar(item.count)} زيارة</div>
                </div>
              ))}
            </div>
          )}
        </Card>

        {tab !== 'custom' ? (
          <>
            <SectionTitle>مقارنة الشهرين</SectionTitle>
            <div className="stack">
              <Card className="tight">
                <div className="row-between">
                  <div>
                    <div className="bold">{prevMonthName}</div>
                    <div className="muted small">{ar(previous.count)} زيارة</div>
                  </div>
                  <span className="bold" style={{ fontSize: 18 }}>{money(previous.total)}</span>
                </div>
              </Card>
              <Card className="tight" style={{ borderColor: '#f6c9da', background: '#fff9fb' }}>
                <div className="row-between">
                  <div>
                    <div className="bold">{monthName}</div>
                    <div className="muted small">{ar(summary.count)} زيارة</div>
                  </div>
                  <div className="center">
                    <span className="bold" style={{ fontSize: 18, color: 'var(--rose)' }}>{money(summary.total)}</span>
                    <div><Chip tone={change >= 0 ? 'green' : 'rose'}>{change >= 0 ? 'زيادة' : 'نقص'} {ar(Math.abs(change))}%</Chip></div>
                  </div>
                </div>
              </Card>
            </div>
          </>
        ) : null}

        <SectionTitle meta="اضغط الزيارة لفتح الفاتورة">زيارات الفترة</SectionTitle>
        <div className="stack">
          {summary.visits.slice(0, 25).map((visit) => (
            <Card key={visit.id} className="tight" onClick={() => setInvoice(visit)}>
              <div className="row-between" style={{ gap: 10 }}>
                <div style={{ minWidth: 0 }}>
                  {/* الاسم الأول، وبعده نوع الزيارة والتاريخ — ولو مش فاضيين في سطر بينزلوا تحته */}
                  <div className="bold" style={{ lineHeight: 1.4 }}>{visit.patient_name || '—'}</div>
                  <div className="muted small" style={{ lineHeight: 1.6, overflowWrap: 'anywhere' }}>
                    {visit.visit_name} · {longDate(visit.date)}
                  </div>
                </div>
                <span style={{ whiteSpace: 'nowrap', flexShrink: 0, textAlign: 'left' }}>
                  <span className="bold" style={{ color: 'var(--rose)', display: 'block' }}>{money(visit.price)}</span>
                  <span className="tiny" style={{ color: (visit.paid ?? 0) >= Number(visit.price ?? 0) ? 'var(--green)' : 'var(--muted)' }}>
                    {(visit.paid ?? 0) >= Number(visit.price ?? 0) ? 'مدفوعة' : `دفعت ${money(visit.paid ?? 0)}`}
                  </span>
                </span>
              </div>
            </Card>
          ))}
          {summary.visits.length === 0 ? <Card className="center muted">لا توجد زيارات في هذه الفترة</Card> : null}
        </div>

        <div className="muted tiny center" style={{ marginTop: 16 }}>
          {tab === 'day' ? longDate(today) : `${longDate(from)} — ${longDate(to)}`}
        </div>
      </div>

      <InvoiceSheet open={Boolean(invoice)} visit={invoice} patientName={invoice?.patient_name} onClose={() => setInvoice(null)} />
    </div>
  );
}
