import { useEffect, useState } from 'react';
import { itemsRepo, paymentsRepo, totalOf } from '../data/repo';
import type { LineItem, VisitRow } from '../data/types';
import { Button, Field, Sheet, useToast } from './components';
import { money, longDate } from '../lib/format';
import { baseLabel } from './booking-editor';

/**
 * فاتورة الزيارة: the base price of the visit type, then every بند underneath
 * it, then what was actually collected and what is still owed.
 */
export function InvoiceSheet({
  open, visit, patientName, onClose, onPaid,
}: {
  open: boolean;
  visit: VisitRow | null;
  patientName?: string;
  onClose: () => void;
  onPaid?: () => void;
}) {
  const [items, setItems] = useState<LineItem[]>([]);
  const [paid, setPaid] = useState(0);
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  useEffect(() => {
    if (!open || !visit) { setItems([]); setPaid(0); setAmount(''); return; }
    itemsRepo.forVisit(visit.id).then(setItems);
    paymentsRepo.paidForVisit(visit.id).then(setPaid);
  }, [open, visit]);

  if (!visit) return null;
  const total = Number(visit.price ?? 0);
  const base = total - items.reduce((sum, item) => sum + Number(item.amount), 0);
  const due = Math.max(0, total - paid);

  async function record(value: number) {
    if (!visit) return;
    setBusy(true);
    try {
      await paymentsRepo.add({ visitId: visit.id, bookingId: visit.booking_id ?? null, amount: value, date: visit.date });
      setPaid(await paymentsRepo.paidForVisit(visit.id));
      setAmount('');
      toast('تم تسجيل الدفعة');
      onPaid?.();
    } catch (err) {
      toast((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title="فاتورة الزيارة">
      <div className="stack">
        {patientName ? <div className="kv"><span className="k">المريضة</span><span className="v bold">{patientName}</span></div> : null}
        <div className="kv"><span className="k">الزيارة</span><span className="v bold">{visit.visit_name}</span></div>
        <div className="kv"><span className="k">التاريخ</span><span className="v">{longDate(visit.date)}</span></div>
        <div className="kv"><span className="k">سعر الزيارة</span><span className="v">{base > 0 ? baseLabel(base) : 'بدون سعر'}</span></div>
        {items.map((item) => (
          <div className="kv" key={item.id}>
            <span className="k">خدمة · {item.label}</span>
            <span className="v" style={{ color: 'var(--plum)' }}>+ {money(item.amount)}</span>
          </div>
        ))}
        {base > 0 || items.length ? (
          <div className="kv" style={{ borderTop: '1px dashed var(--line)', paddingTop: 8 }}>
            <span className="k bold">الإجمالي</span>
            <span className="v bold" style={{ color: 'var(--rose)', fontSize: 18 }}>{money(totalOf(base, items))}</span>
          </div>
        ) : null}
        <div className="kv">
          <span className="k">المدفوع</span>
          <span className="v bold" style={{ color: 'var(--green)' }}>{money(paid)}</span>
        </div>
        <div className="kv">
          <span className="k bold">الباقي</span>
          <span className="v bold" style={{ color: due ? 'var(--rose)' : 'var(--green)', fontSize: 18 }}>{money(due)}</span>
        </div>

        {due > 0 ? (
          <>
            <Field label="مبلغ اتدفع دلوقتي" value={amount} onChange={setAmount} placeholder={String(due)} />
            <div className="row" style={{ gap: 8 }}>
              <Button variant="ghost" block disabled={busy} onClick={() => record(due)}>دفعت الكل</Button>
              <Button block disabled={busy || !amount.trim()} onClick={() => record(Number(amount.replace(/\D/g, '')))}>تسجيل دفعة</Button>
            </div>
          </>
        ) : (
          <div className="notice" style={{ background: 'var(--green-bg)', color: 'var(--green)' }}>الزيارة مدفوعة بالكامل.</div>
        )}
        <div className="muted tiny center">الإيراد في التقارير بيتحسب من اللي اتدفع فعلًا، مش من سعر الزيارة.</div>
      </div>
    </Sheet>
  );
}
