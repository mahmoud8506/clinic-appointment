import type { JSX } from 'react';

const paths: Record<string, JSX.Element> = {
  key: (<><circle cx="8" cy="15" r="4" /><path d="M11 12l9-9" /><path d="M17 6l3 3" /><path d="M14 9l3 3" /></>),
  bell: (<><path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.7 21a2 2 0 0 1-3.4 0" /></>),
  logout: (<><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="M16 17l5-5-5-5" /><path d="M21 12H9" /></>),
  back: (<><path d="M9 6l6 6-6 6" /></>),
  forward: (<><path d="M15 6l-6 6 6 6" /></>),
  search: (<><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></>),
  plus: (<><path d="M12 5v14M5 12h14" /></>),
  /**
   * الكالندر: نفس العائلة (viewBox 24، نفس السماكة) بس بشريط علوي مليان
   * ونقط، عشان الوزن البصري يساوي أيقونات المرضى والإيراد والإعدادات.
   */
  calendar: (<>
    <rect x="4.4" y="5.6" width="15.2" height="14.2" rx="3.4" />
    <rect x="4.4" y="5.6" width="15.2" height="4" rx="3" fill="currentColor" stroke="none" />
    <path d="M8.4 3.9v3.2M15.6 3.9v3.2" />
    <path d="M8.3 13.9h.01M12 13.9h.01M15.7 13.9h.01M8.3 16.9h.01M12 16.9h.01" />
  </>),
  clock: (<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>),
  users: (<><circle cx="9" cy="7.8" r="3.5" /><path d="M3 20.4a6 6 0 0 1 12 0" /><path d="M16.2 11a3.2 3.2 0 1 0 0-6.4" /><path d="M18.6 20.4a5.2 5.2 0 0 0-3.2-4.9" /></>),
  chart: (<><path d="M5.5 19.5V10M11 19.5V4.5M16.5 19.5v-6.5M19.5 19.5H4" /></>),
  settings: (<><circle cx="12" cy="12" r="3.2" /><path d="M3.5 12h2.1M18.4 12h2.1M12 3.5v2.1M12 18.4v2.1M6 6l1.5 1.5M16.5 16.5L18 18M18 6l-1.5 1.5M7.5 16.5L6 18" /></>),
  qr: (<><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><path d="M14 14h3v3h-3zM20 14v.01M20 20v.01M14 20v.01" /></>),
  eye: (<><path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6-10-6-10-6z" /><circle cx="12" cy="12" r="2.6" /></>),
  eyeOff: (<><path d="M3 3l18 18" /><path d="M10.6 6.2A9.6 9.6 0 0 1 12 6c6.4 0 10 6 10 6a17 17 0 0 1-3 3.5" /><path d="M6.3 7.9A17 17 0 0 0 2 12s3.6 6 10 6a9.7 9.7 0 0 0 3.4-.6" /></>),
  download: (<><path d="M12 3v12" /><path d="M7 11l5 5 5-5" /><path d="M4 21h16" /></>),
  trash: (<><path d="M4 7h16" /><path d="M9 7V4h6v3" /><path d="M6 7l1 14h10l1-14" /></>),
  edit: (<><path d="M4 20h4l10-10a2.8 2.8 0 0 0-4-4L4 16v4z" /><path d="M14 6l4 4" /></>),
  check: (<><path d="M4 12.5l5 5L20 6.5" /></>),
  close: (<><path d="M6 6l12 12M18 6L6 18" /></>),
  whatsapp: (<><path d="M20.5 11.6a8.4 8.4 0 0 1-12.4 7.4L3.5 20.5l1.5-4.5A8.4 8.4 0 1 1 20.5 11.6z" /><path d="M8.7 8.2c.3 3 2.2 4.9 5.1 5.6l1-1.3 1.7.8-.4 1.5c-2.9.5-6.6-2.4-7.6-5.6l1.4-.6z" /></>),
  lock: (<><rect x="4" y="10" width="16" height="11" rx="3" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></>),
  phone: (<><path d="M6 3h3l2 5-2.5 1.5a11 11 0 0 0 5 5L15 12l5 2v3a2 2 0 0 1-2.2 2A16 16 0 0 1 4 5.2 2 2 0 0 1 6 3z" /></>),
  file: (<><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5" /><path d="M9 13h6M9 17h4" /></>),
  dots: (<><circle cx="12" cy="5" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="12" cy="19" r="1.6" /></>),
  home: (<><path d="M4 11l8-7 8 7" /><path d="M6 10v10h12V10" /></>),
  pin: (<><path d="M12 21s7-6.1 7-11a7 7 0 1 0-14 0c0 4.9 7 11 7 11z" /><circle cx="12" cy="10" r="2.6" /></>),
  stethoscope: (<><path d="M6 3v6a4 4 0 0 0 8 0V3" /><path d="M10 13v3a4 4 0 0 0 8 0v-3" /><circle cx="18" cy="10" r="2" /></>),
  scan: (<><path d="M4 8V5a1 1 0 0 1 1-1h3M20 8V5a1 1 0 0 0-1-1h-3M4 16v3a1 1 0 0 0 1 1h3M20 16v3a1 1 0 0 1-1 1h-3" /><path d="M8 12h8" /></>),
  clipboard: (<><rect x="5" y="4" width="14" height="17" rx="2.5" /><path d="M9 4V3h6v1" /><path d="M8.5 10h7M8.5 14h5" /></>),
  alert: (<><circle cx="12" cy="12" r="9" /><path d="M12 8v5M12 16v.01" /></>),
  /** طابعة: نفس عائلة الأيقونات، للطباعة. */
  printer: (<><path d="M7 9V3h10v6" /><rect x="4" y="9" width="16" height="8" rx="2.5" /><path d="M7 17h10v4H7z" /></>),
  arrowLeft: (<><path d="M19 12H5" /><path d="M11 6l-6 6 6 6" /></>),
  /** مقبض السحب: نقطتين في تلات صفوف. */
  grip: (<><circle cx="9" cy="6" r="1.5" /><circle cx="15" cy="6" r="1.5" /><circle cx="9" cy="12" r="1.5" /><circle cx="15" cy="12" r="1.5" /><circle cx="9" cy="18" r="1.5" /><circle cx="15" cy="18" r="1.5" /></>),
};

export type IconName = keyof typeof paths;

export function Icon({ name, size = 20, strokeWidth = 1.9 }: { name: IconName; size?: number; strokeWidth?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {paths[name]}
    </svg>
  );
}
