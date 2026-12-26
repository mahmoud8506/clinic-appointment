import { useEffect, useState } from 'react';
import { itemsRepo, totalOf } from '../data/repo';
import type { LineItem, VisitRow } from '../data/types';
import { Sheet } from './components';
import { money, longDate } from '../lib/format';
import { baseLabel } from './booking-editor';

/**
 * فاتورة الزيارة: the base price of the visit type, then every بند underneath
 * it, then the total that was counted in the day's revenue.
 */
export function InvoiceSheet({
  open, visit, patientName, onClose,
}: {
  open: boolean;
  visit: VisitRow | null;
  patientName?: string;
  onClose: () => void;
}) {
  const [items, setItems] = useState<LineItem[]>([]);

  useEffect(() => {
    if (!open || !visit) { setItems([]); return; }
    itemsRepo.forVisit(visit.id).then(setItems);
  }, [open, visit]);

  if (!visit) return null;
  const total = Number(visit.price ?? 0);
  const base = total - items.reduce((sum, item) => sum + Number(item.amount), 0);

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
        <div className="muted tiny center">الإجمالي ده هو اللي محسوب في إيراد اليوم.</div>
      </div>
    </Sheet>
  );
}
