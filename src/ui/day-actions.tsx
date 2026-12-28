import { navigate } from '../router';
import { ar } from '../lib/format';
import { Icon } from './icons';

/**
 * سطر «اليوم»: العدد، وقائمة الانتظار، وإضافة موعد، ومسح الكارت، وطباعة الجدول.
 * نفس السطر بالظبط في «مواعيد اليوم» وفي الرئيسية — مكوّن واحد.
 */
export function DayActionsRow({ date, total }: { date: string; total: number }) {
  return (
    <div className="day-row">
      <div className="day-total">اليوم <b>{ar(total)}</b></div>
      <div className="day-acts">
        <button className="qic qic-label" aria-label="قائمة الانتظار" onClick={() => navigate('/queue')}>
          <Icon name="clipboard" size={17} />
          <span>قائمة الانتظار</span>
        </button>
        <button className="qic qic-label" aria-label="إضافة موعد" onClick={() => navigate('/booking')}>
          <Icon name="plus" size={17} />
          <span>إضافة موعد</span>
        </button>
        <button className="qic qic-print" aria-label="مسح الكارت" onClick={() => navigate('/scan')}>
          <Icon name="qr" size={17} />
        </button>
        <button className="qic qic-print" aria-label="طباعة جدول اليوم" onClick={() => navigate(`/print-day/${date}`)}>
          <Icon name="printer" size={17} />
        </button>
      </div>
    </div>
  );
}
