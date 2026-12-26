import { useEffect, useState } from 'react';
import { HeaderActions, useApp } from '../App';
import { revenueRepo } from '../data/repo';
import { Button, Card, Chip, Field, Header, SectionTitle, Tabs, useToast } from '../ui/components';
import { InvoiceSheet } from '../ui/invoice';
import type { VisitRow } from '../data/types';
import { Icon } from '../ui/icons';
import { MONTHS, ar, isoOf, longDate, money, parseISO, todayISO } from '../lib/format';
import { downloadFile } from '../lib/image';

type Summary = { total: number; count: number; average: number; byType: Array<{ name: string; total: number; count: number }>; visits: VisitRow[] };

export function RevenuePage() {
  const { canSeeMoney } = useApp();
  const today = todayISO();
  const [tab, setTab] = useState<'day' | 'month' | 'custom'>('month');
  const [summary, setSummary] = useState<Summary>({ total: 0, count: 0, average: 0, byType: [], visits: [] });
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
      <div className="screen">
        <Tabs
          value={tab}
          onChange={setTab}
          items={[{ value: 'day', label: 'اليوم' }, { value: 'month', label: 'هذا الشهر' }, { value: 'custom', label: 'فترة محددة' }]}
        />

        {tab === 'custom' ? (
          <div className="row" style={{ gap: 10, marginTop: 12 }}>
            <div className="grow"><Field label="من" value={from} onChange={setFrom} type="date" /></div>
            <div className="grow"><Field label="إلى" value={to} onChange={setTo} type="date" /></div>
          </div>
        ) : null}

        <div style={{
          background: 'linear-gradient(150deg, #c2185b 0%, #a81450 60%, #8d1145 100%)',
          borderRadius: 26, padding: 20, color: '#fff', marginTop: 14,
          boxShadow: '0 16px 30px rgba(194,24,91,0.24)',
        }}>
          <div style={{ opacity: 0.9, fontWeight: 700 }}>
            إجمالي الإيراد · {tab === 'day' ? 'اليوم' : tab === 'month' ? monthName : 'الفترة'}
          </div>
          <div style={{ fontSize: 34, fontWeight: 800, margin: '6px 0 12px' }}>{money(summary.total)}</div>
          <div className="row" style={{ gap: 8 }}>
            <span className="chip" style={{ background: 'rgba(255,255,255,0.2)', color: '#fff' }}>{ar(summary.count)} زيارة مكتملة</span>
            <span className="chip" style={{ background: 'rgba(255,255,255,0.2)', color: '#fff' }}>متوسط الزيارة {money(summary.average)}</span>
          </div>
        </div>

        <SectionTitle action={<button className="btn-plain" onClick={() => window.print()}>تصدير PDF</button>}>حسب نوع الزيارة · أعلى ٣</SectionTitle>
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
          {summary.byType.length === 0 ? <Card className="center muted">لا توجد زيارات في هذه الفترة</Card> : null}
        </div>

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
              <div className="row-between">
                <div>
                  <div className="bold">{visit.visit_name}</div>
                  <div className="muted small">{longDate(visit.date)}</div>
                </div>
                <span className="bold" style={{ color: 'var(--rose)' }}>{money(visit.price)}</span>
              </div>
            </Card>
          ))}
          {summary.visits.length === 0 ? <Card className="center muted">لا توجد زيارات في هذه الفترة</Card> : null}
        </div>

        <div className="muted tiny center" style={{ marginTop: 16 }}>
          {tab === 'day' ? longDate(today) : `${longDate(from)} — ${longDate(to)}`}
        </div>
      </div>

      <InvoiceSheet open={Boolean(invoice)} visit={invoice} onClose={() => setInvoice(null)} />
    </div>
  );
}
