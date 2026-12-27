import { useEffect, useState } from 'react';
import { useApp } from '../App';
import { bookingsRepo } from '../data/repo';
import { STATUS_LABEL, type BookingRow } from '../data/types';
import { ar, clock12, longDate, todayISO } from '../lib/format';
import { navigate } from '../router';

/**
 * «طباعة جدول اليوم»: صفحة ورقية بسيطة — اسم العيادة والتاريخ وجدول المواعيد.
 * نفس البيانات اللي في «مواعيد اليوم»، من غير أزرار ولا ألوان، وبتفتح الطباعة لوحدها.
 */
export function PrintDayPage({ date }: { date?: string }) {
  const { clinic } = useApp();
  const day = date || todayISO();
  const [rows, setRows] = useState<BookingRow[] | null>(null);

  useEffect(() => {
    bookingsRepo.byDate(day).then(setRows);
  }, [day]);

  useEffect(() => {
    if (!rows) return;
    const timer = window.setTimeout(() => window.print(), 500);
    return () => window.clearTimeout(timer);
  }, [rows]);

  const list = (rows ?? []).slice().sort((a, b) => (a.time < b.time ? -1 : 1));

  return (
    <div className="print-page">
      <div className="no-print row" style={{ gap: 8, marginBottom: 14 }}>
        <button className="btn-plain bold" onClick={() => navigate('/today')}>رجوع</button>
        <button className="btn-plain bold" onClick={() => window.print()}>طباعة</button>
      </div>

      <div className="print-head">
        <div className="print-clinic">{clinic?.name || 'العيادة'}</div>
        <div className="print-date">{longDate(day)}</div>
        <div className="print-count">{ar(list.length)} موعد</div>
      </div>

      <table className="print-table">
        <thead>
          <tr>
            <th>الوقت</th>
            <th>المريضة</th>
            <th>الموبايل</th>
            <th>نوع الزيارة</th>
            <th>الحالة</th>
            <th>رقم الحجز</th>
          </tr>
        </thead>
        <tbody>
          {list.map((row) => (
            <tr key={row.id}>
              <td>{clock12(row.time)}</td>
              <td>{row.patient_name}</td>
              <td dir="ltr">{row.patient_phone ?? ''}</td>
              <td>{row.visit_name}</td>
              <td>{STATUS_LABEL[row.status] ?? row.status}</td>
              <td dir="ltr">{row.ref}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {rows && list.length === 0 ? <div className="print-empty">لا توجد مواعيد في هذا اليوم</div> : null}
      {clinic?.address ? <div className="print-foot">{clinic.address}</div> : null}
    </div>
  );
}
