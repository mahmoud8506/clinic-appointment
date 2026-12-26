import { useCallback, useEffect, useState } from 'react';
import { bookingsRepo, itemsRepo, servicesRepo, totalOf, visitTypesRepo } from '../data/repo';
import type { BookingRow, LineItem, Service, VisitType } from '../data/types';
import { Button, Field, Sheet, useToast } from './components';
import { Icon } from './icons';
import { ar, money } from '../lib/format';

export function baseLabel(price: number | null | undefined): string {
  return price === null || price === undefined ? 'بدون سعر' : money(price);
}

/** سعر الزيارة / البنود / الإجمالي — always the three lines, so the number is explainable. */
export function PriceBlock({
  price, items, canEdit, onRemove, onEdit, servicePrices,
}: {
  price: number | null | undefined;
  items: LineItem[];
  canEdit?: boolean;
  onRemove?: (item: LineItem) => void;
  onEdit?: (item: LineItem) => void;
  servicePrices?: Record<number, number | null>;
}) {
  return (
    <div>
      <div className="kv">
        <span className="k">سعر الزيارة</span>
        <span className="v">{baseLabel(price)}</span>
      </div>
      {items.map((item) => (
        <div className="kv" key={item.id}>
          <span className="k">
            خدمة · {item.label}
            {item.service_id && servicePrices && servicePrices[item.service_id] !== item.amount ? (
              <span className="chip chip-rose tiny" style={{ marginInlineStart: 6 }}>معدّل للزيارة</span>
            ) : null}
          </span>
          <span className="v">
            <span style={{ color: 'var(--plum)' }}>+ {money(item.amount)}</span>
            {canEdit && onEdit ? (
              <button
                className="btn-plain"
                style={{ marginInlineStart: 8, color: 'var(--plum)' }}
                onClick={() => onEdit(item)}
                aria-label={`تعديل ${item.label}`}
              >
                <Icon name="edit" size={13} />
              </button>
            ) : null}
            {canEdit && onRemove ? (
              <button
                className="btn-plain"
                style={{ marginInlineStart: 8, color: 'var(--rose)' }}
                onClick={() => onRemove(item)}
                aria-label={`حذف ${item.label}`}
              >
                <Icon name="close" size={14} />
              </button>
            ) : null}
          </span>
        </div>
      ))}
      {(price !== null && price !== undefined) || items.length ? (
        <div className="kv" style={{ borderTop: '1px dashed var(--line)', marginTop: 4, paddingTop: 8 }}>
          <span className="k bold">الإجمالي</span>
          <span className="v bold" style={{ color: 'var(--rose)', fontSize: 17 }}>{money(totalOf(price, items))}</span>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Change the visit type of an existing booking and add or remove بنود. The
 * reference and the identity of the booking never change; the price follows the
 * new visit type from settings, and every change is written to the audit log.
 */
export function BookingEditorSheet({
  open, bookingId, onClose, onChanged,
}: {
  open: boolean;
  bookingId: number | null;
  onClose: () => void;
  onChanged: () => void | Promise<void>;
}) {
  const [booking, setBooking] = useState<BookingRow | null>(null);
  const [items, setItems] = useState<LineItem[]>([]);
  const [types, setTypes] = useState<VisitType[]>([]);
  const [label, setLabel] = useState('');
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [services, setServices] = useState<Service[]>([]);
  const availableServices = services;
  const [editing, setEditing] = useState<LineItem | null>(null);
  const [editAmount, setEditAmount] = useState('');
  const toast = useToast();
  const available = availableServices.filter((service) => !items.some((item) => item.service_id === service.id));

  const load = useCallback(async () => {
    if (!bookingId) return;
    setBooking((await bookingsRepo.get(bookingId)) ?? null);
    setItems(await itemsRepo.forBooking(bookingId));
  }, [bookingId]);

  useEffect(() => {
    if (!open) return;
    visitTypesRepo.list().then(setTypes);
    servicesRepo.list().then(setServices);
    load();
  }, [open, load]);

  async function pickType(type: VisitType) {
    if (!bookingId || busy) return;
    if (Number(booking?.visit_type_id) === Number(type.id)) return;
    setError('');
    setBusy(true);
    try {
      await bookingsRepo.changeVisitType(bookingId, type.id);
      await load();
      await onChanged();
      toast(`النوع بقى ${type.name} · ${money(type.price)}`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function addItem() {
    if (!bookingId) return;
    setError('');
    try {
      await itemsRepo.addToBooking(bookingId, label, Number(amount));
      setLabel('');
      setAmount('');
      await load();
      await onChanged();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function removeItem(item: LineItem) {
    await itemsRepo.removeFromBooking(item.id);
    await load();
    await onChanged();
  }

  return (
    <Sheet open={open} onClose={onClose} title="تعديل الزيارة والسعر">
      {booking ? (
        <div className="stack">
          <div className="row-between">
            <span className="bold">{booking.patient_name}</span>
            <span className="chip chip-plum tiny" dir="ltr">#{ar(booking.ref)}</span>
          </div>

          <div>
            <div className="field-label" style={{ marginBottom: 6 }}>نوع الزيارة</div>
            <div className="wrap" style={{ justifyContent: 'flex-start' }}>
              {types.map((type) => (
                <button
                  key={type.id}
                  className={`seg-item ${Number(booking.visit_type_id) === Number(type.id) ? 'active' : ''}`}
                  onClick={() => pickType(type)}
                  disabled={busy}
                >
                  {type.name}
                </button>
              ))}
            </div>
            <div className="muted tiny" style={{ marginTop: 6 }}>
              السعر بيتبع نوع الزيارة من الإعدادات، ورقم الحجز ما بيتغيرش.
            </div>
          </div>

          <PriceBlock
            price={booking.price}
            items={items}
            canEdit
            onRemove={removeItem}
            onEdit={(item) => { setEditing(item); setEditAmount(String(item.amount)); }}
            servicePrices={Object.fromEntries(services.map((service) => [service.id, service.price]))}
          />

          {editing ? (
            <div className="card tight" style={{ background: '#fff7fa' }}>
              <div className="bold small" style={{ marginBottom: 6 }}>سعر «{editing.label}» في الزيارة دي</div>
              <div className="row" style={{ gap: 8 }}>
                <div className="grow"><Field label="المبلغ" value={editAmount} onChange={setEditAmount} inputMode="numeric" /></div>
                <div style={{ width: 96, alignSelf: 'end' }}>
                  <Button variant="soft" block className="btn-sm" onClick={async () => {
                    setError('');
                    try {
                      await itemsRepo.updateAmount(editing.id, Number(editAmount));
                      setEditing(null);
                      await load();
                      await onChanged();
                    } catch (err) { setError((err as Error).message); }
                  }}>حفظ</Button>
                </div>
              </div>
              <div className="muted tiny" style={{ marginTop: 6 }}>
                التعديل للزيارة دي بس — سعر الخدمة في صفحة الخدمات ما بيتغيرش.
                <button className="btn-plain" style={{ marginInlineStart: 8 }} onClick={() => setEditing(null)}>إلغاء</button>
              </div>
            </div>
          ) : null}

          <div>
            <div className="field-label" style={{ marginBottom: 6 }}>إضافة خدمة للزيارة</div>
            {available.length ? (
              <div className="wrap" style={{ justifyContent: 'flex-start', marginBottom: 8 }}>
                {available.map((service) => (
                  <button
                    key={service.id}
                    className="seg-item"
                    onClick={async () => {
                      if (!bookingId) return;
                      setError('');
                      try {
                        await itemsRepo.addToBooking(bookingId, service.name, Number(service.price ?? 0));
                        await load();
                        await onChanged();
                      } catch (err) { setError((err as Error).message); }
                    }}
                  >
                    {service.name}{service.price === null ? '' : ` · ${money(service.price)}`}
                  </button>
                ))}
              </div>
            ) : null}
            <div className="row" style={{ gap: 8 }}>
              <div className="grow"><Field label="خدمة غير موجودة في القائمة" value={label} onChange={setLabel} placeholder="اكتب اسم الخدمة" /></div>
              <div style={{ width: 110 }}><Field label="المبلغ" value={amount} onChange={setAmount} inputMode="numeric" placeholder="١٥٠" /></div>
            </div>
            <div style={{ marginTop: 8 }}>
              <Button variant="soft" block className="btn-sm" onClick={addItem}>
                <Icon name="plus" size={15} />إضافة الخدمة
              </Button>
            </div>
          </div>

          {error ? <div className="notice"><Icon name="alert" size={16} />{error}</div> : null}
          <Button block onClick={onClose}>تم</Button>
        </div>
      ) : (
        <div className="muted center">جارٍ التحميل…</div>
      )}
    </Sheet>
  );
}
