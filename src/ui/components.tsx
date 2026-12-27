import { createContext, useCallback, useContext, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { Icon, type IconName } from './icons';
import { ar } from '../lib/format';
import { STATUS_COLOR, STATUS_LABEL, STATUS_TONE, type BookingStatus } from '../data/types';
import { qrDataUrl } from '../lib/qr';

/**
 * الهيدر واحد في كل الصفحات: العنوان والتاريخ على سطر واحد لكل واحد فيهم،
 * وعلى الشمال أيقونتين بس — الإشعارات والخروج. الرجوع من زرار الموبايل نفسه.
 */
export function Header({
  title, subtitle, onBack, backTo = '/dashboard', actions, stats,
}: {
  title: string;
  subtitle?: string;
  /** بتتقبل للتوافق مع الصفحات القديمة، ومش بتترسم. */
  onBack?: boolean;
  backTo?: string;
  actions?: ReactNode;
  link?: ReactNode;
  /** The page's own numbers, in the same tiles on every screen. */
  stats?: Array<{ value: string; label: string; small?: boolean; onClick?: () => void }>;
}) {
  return (
    <div className="hdr ag-hero">
      <div className="ag-hero-top">
        {/* العنوان فوق على طول، والتاريخ تحته، والأيقونات على نفس السطر */}
        <div className="ag-head-text">
          <h1 className="ag-title">{title}</h1>
          {subtitle ? <div className="ag-sub">{subtitle}</div> : null}
        </div>
        <div className="ag-head-side">
          {onBack ? (
            <button className="ag-ic" onClick={() => (backTo ? (location.hash = backTo) : history.back())} aria-label="رجوع">
              <Icon name="back" size={18} />
            </button>
          ) : null}
          {actions}
        </div>
      </div>
      {stats && stats.length ? (
        <div className="ag-stats">
          {stats.map((item) => {
            const body = (
              <>
                <b className={item.small ? 'ag-money' : undefined}>{item.value}</b>
                <span>{item.label}</span>
              </>
            );
            return item.onClick
              ? <button className="ag-stat" key={item.label} onClick={item.onClick}>{body}</button>
              : <div className="ag-stat" key={item.label}>{body}</div>;
          })}
        </div>
      ) : null}
    </div>
  );
}

export function Card({ children, className = '', onClick, style }: { children: ReactNode; className?: string; onClick?: () => void; style?: CSSProperties }) {
  if (onClick) {
    return (
      <button className={`card clickable ${className}`} style={style} onClick={onClick}>
        {children}
      </button>
    );
  }
  return <div className={`card ${className}`} style={style}>{children}</div>;
}

export function Chip({ children, tone = 'muted', className = '' }: { children: ReactNode; tone?: 'plum' | 'rose' | 'green' | 'muted' | 'outline'; className?: string }) {
  return <span className={`chip chip-${tone} ${className}`}>{children}</span>;
}

export function RefBadge({ value }: { value: string }) {
  return <span className="chip chip-plum tiny" dir="ltr" style={{ padding: '2px 8px', flex: '0 0 auto' }}>{ar(value)}</span>;
}

export function StatusChip({ status }: { status: BookingStatus }) {
  return <span className={`chip c-${STATUS_COLOR[status]}`}>{STATUS_LABEL[status]}</span>;
}

export function Button({
  children, onClick, variant = 'primary', block, type = 'button', disabled, className = '',
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: 'primary' | 'ghost' | 'soft' | 'plain';
  block?: boolean;
  type?: 'button' | 'submit';
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type={type}
      className={`btn btn-${variant} ${block ? 'btn-block' : ''} ${className}`}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </button>
  );
}

export function Field({
  label, value, onChange, placeholder, type = 'text', eye, inputMode, autoFocus,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  type?: string;
  eye?: boolean;
  inputMode?: 'text' | 'numeric' | 'tel' | 'decimal';
  autoFocus?: boolean;
}) {
  const [reveal, setReveal] = useState(false);
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <span className="field-row">
        <input
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          type={eye && reveal ? 'text' : type}
          inputMode={inputMode}
          autoFocus={autoFocus}
        />
        {eye ? (
          <button type="button" className="field-eye" onClick={() => setReveal((v) => !v)} aria-label="إظهار كلمة المرور">
            <Icon name={reveal ? 'eyeOff' : 'eye'} size={18} />
          </button>
        ) : null}
      </span>
    </label>
  );
}

export function SectionTitle({ children, action, meta }: { children: ReactNode; action?: ReactNode; meta?: ReactNode }) {
  return (
    <div className="section-title">
      <div>{children}</div>
      {action}
      {meta ? <div className="muted small">{meta}</div> : null}
    </div>
  );
}

export function Avatar({ name, tone = 'rose', size, round }: { name: string; tone?: 'rose' | 'plum'; size?: 'sm'; round?: boolean }) {
  return (
    <span className={`avatar ${tone === 'plum' ? 'plum' : ''} ${size === 'sm' ? 'sm' : ''} ${round ? 'round' : ''}`}>
      {name.trim().charAt(0) || '؟'}
    </span>
  );
}

export function Stat({ value, label }: { value: ReactNode; label: string }) {
  return (
    <div className="stat">
      <div className="stat-value">{value}</div>
      <div className="stat-label">{label}</div>
    </div>
  );
}

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title?: string; children: ReactNode }) {
  if (!open) return null;
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(event) => event.stopPropagation()}>
        <div className="sheet-grip" />
        {title ? <div className="sheet-title">{title}</div> : null}
        {children}
      </div>
    </div>
  );
}

export function Empty({ text }: { text: string }) {
  return <div className="card center muted" style={{ padding: '26px 16px' }}>{text}</div>;
}

export function Stepper({ value, onChange, min = 1, max = 240, suffix }: { value: number; onChange: (v: number) => void; min?: number; max?: number; suffix?: string }) {
  return (
    <div className="row" style={{ gap: 6 }}>
      <button className="icon-btn plain" onClick={() => onChange(Math.min(max, value + 1))} aria-label="زيادة" style={{ background: '#fce8ef' }}>
        <Icon name="plus" size={16} />
      </button>
      <span className="bold" style={{ minWidth: 74, textAlign: 'center' }}>
        {ar(value)} {suffix ?? ''}
      </span>
      <button className="icon-btn plain" onClick={() => onChange(Math.max(min, value - 1))} aria-label="تقليل" style={{ background: '#f4eef1' }}>
        <span style={{ fontSize: 18, lineHeight: 1 }}>−</span>
      </button>
    </div>
  );
}

export function Toggle({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  return (
    <button
      onClick={() => onChange(!on)}
      aria-label="تبديل"
      style={{
        width: 48, height: 28, borderRadius: 14, padding: 3, display: 'flex',
        alignItems: 'center', background: on ? 'var(--rose)' : '#e6dbe0',
        justifyContent: on ? 'flex-start' : 'flex-end', transition: 'background .15s',
      }}
    >
      <span style={{ width: 22, height: 22, borderRadius: '50%', background: '#fff', display: 'block' }} />
    </button>
  );
}

export function QrImage({ text, size = 200 }: { text: string; size?: number }) {
  const [src, setSrc] = useState<string>('');
  useEffect(() => {
    let alive = true;
    qrDataUrl(text).then((url) => { if (alive) setSrc(url); });
    return () => { alive = false; };
  }, [text]);
  return (
    <div className="qr-wrap">
      {src ? <img src={src} alt="كارت الحجز" width={size} height={size} /> : <div style={{ width: size, height: size }} />}
    </div>
  );
}

export function Tabs<T extends string>({ items, value, onChange }: { items: Array<{ value: T; label: string }>; value: T; onChange: (v: T) => void }) {
  return (
    <div className="tabs">
      {items.map((item) => (
        <button key={item.value} className={`tab ${value === item.value ? 'active' : ''}`} onClick={() => onChange(item.value)}>
          {item.label}
        </button>
      ))}
    </div>
  );
}

/* ---------- toast ---------- */
const ToastContext = createContext<(message: string) => void>(() => {});
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState<string | null>(null);
  const show = useCallback((text: string) => setMessage(text), []);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(null), 2200);
    return () => clearTimeout(timer);
  }, [message]);
  const value = useMemo(() => show, [show]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      {message ? (
        <div className="toast">
          <Icon name="check" size={16} />
          {message}
        </div>
      ) : null}
    </ToastContext.Provider>
  );
}

export function RowLink({ icon, title, subtitle, onClick, tone = 'plum' }: { icon: IconName; title: string; subtitle?: string; onClick: () => void; tone?: 'rose' | 'plum' | 'green' }) {
  const bg = tone === 'green' ? 'var(--green-bg)' : tone === 'rose' ? 'var(--rose-bg)' : 'var(--plum-bg)';
  const color = tone === 'green' ? 'var(--green)' : tone === 'rose' ? 'var(--rose)' : 'var(--plum)';
  return (
    <button className="list-row" onClick={onClick}>
      <span style={{ width: 40, height: 40, borderRadius: 13, background: bg, color, display: 'grid', placeItems: 'center', flex: '0 0 auto' }}>
        <Icon name={icon} size={19} />
      </span>
      <span className="grow">
        <span className="bold" style={{ display: 'block' }}>{title}</span>
        {subtitle ? <span className="muted small" style={{ display: 'block' }}>{subtitle}</span> : null}
      </span>
      <span className="chevron"><Icon name="forward" size={18} /></span>
    </button>
  );
}
