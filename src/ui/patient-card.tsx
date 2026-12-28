import { openWhatsApp } from '../lib/whatsapp-open';
import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { useEffect, useState } from 'react';
import type { Clinic, Patient } from '../data/types';
import { ar, clock12, longDate } from '../lib/format';
import { formatPhone } from '../data/repo';
import { qrDataUrl } from '../lib/qr';
import { Button, useToast } from './components';
import { Icon } from './icons';

export interface CardBooking {
  visit_name: string;
  date: string;
  time: string;
  /** رقم الحجز — الكود على الكارت بيحمله، فالاستقبال بيمسحه ويسجل الحضور. */
  ref?: string;
  status?: string;
}

/** Print-quality size: 300 dpi at 90 × 128 mm. */
const W = 1063;
const H = 1512;

/**
 * Draws the patient's card onto a canvas. Everything the staff share or print
 * comes from this one drawing, so the screen, the image and WhatsApp agree.
 */
export async function buildCardCanvas(clinic: Clinic, patient: Patient, next: CardBooking | null): Promise<HTMLCanvasElement> {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('تعذر تجهيز الكارت');

  const rose = '#c2185b';
  const plum = '#6a1b9a';
  const ink = '#2b1b23';
  const muted = '#9b8a92';
  const font = (size: number, weight = 400) => `${weight} ${size}px "Cairo", "Tajawal", system-ui, sans-serif`;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#f0dbe4';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, W - 6, H - 6);

  // header band — the logo in its own column, the full names wrapped beside it
  const band = 380;
  const grad = ctx.createLinearGradient(0, 0, W, band);
  grad.addColorStop(0, '#c2185b');
  grad.addColorStop(1, '#7a2f5e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, band);

  const logoSize = 168;
  const logoX = W - 64 - logoSize;
  const logoY = (band - logoSize) / 2;
  // عرض بيل رقم الحجز بيتقاس قبل النص عشان النص يبدأ بعده
  let refPillWidth = 0;
  if (next?.ref) {
    ctx.save();
    ctx.direction = 'ltr';
    ctx.font = font(64, 800);
    refPillWidth = ctx.measureText(next.ref.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))).width + 64;
    ctx.restore();
  }
  const textRight = logoX - 40;
  // النص بيمنع نفسه من إنه يدخل تحت بيل رقم الحجز
  const textLeft = refPillWidth ? 56 + refPillWidth + 28 : 64;
  const textWidth = Math.max(220, textRight - textLeft);

  const logoImg = clinic.logo ? await loadImage(clinic.logo).catch(() => null) : null;
  if (logoImg) {
    ctx.save();
    ctx.beginPath();
    roundRect(ctx, logoX, logoY, logoSize, logoSize, 34);
    ctx.clip();
    ctx.drawImage(logoImg, logoX, logoY, logoSize, logoSize);
    ctx.restore();
  } else {
    drawInitial(ctx, clinic, logoX, logoY, logoSize);
  }

  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffffff';
  let headY = 150;
  for (const line of wrapLines(ctx, clinic.name || 'عيادة', textWidth, 46, 3, 800)) {
    fitText(ctx, line, textRight, headY, textWidth, 46, 800);
    headY += 54;
  }
  const doctorLine = `${clinic.doctor_title} ${clinic.doctor_name}`.trim();
  if (doctorLine) {
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    headY += 4;
    for (const line of wrapLines(ctx, doctorLine, textWidth, 32, 2, 700)) {
      fitText(ctx, line, textRight, headY, textWidth, 32, 700);
      headY += 40;
    }
  }
  ctx.textAlign = 'center';

  // رقم الحجز في هيدر الكارت: كبير وواضح، والاستقبال بيقراه من بعيد
  if (next?.ref) {
    const refText = next.ref.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
    ctx.save();
    ctx.direction = 'ltr';
    ctx.textAlign = 'left';
    ctx.font = font(64, 800);
    const refWidth = ctx.measureText(refText).width;
    const pillX = 56;
    const pillW = refWidth + 64;
    const pillY = 56;
    const pillH = 108;
    ctx.fillStyle = 'rgba(255,255,255,0.20)';
    ctx.beginPath();
    roundRect(ctx, pillX, pillY, pillW, pillH, 26);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textBaseline = 'middle';
    ctx.fillText(refText, pillX + 32, pillY + pillH / 2 + 2);
    ctx.textBaseline = 'alphabetic';
    ctx.restore();
  }


  // body — no label line: the name leads the card
  ctx.fillStyle = ink;
  fitText(ctx, patient.name, W / 2, 476, W - 150, 58, 800);
  ctx.fillStyle = muted;
  // her own mobile only — it is also her username; the file number does not print on the card
  fitText(ctx, patient.phone.replace(/\D/g, ''), W / 2, 534, W - 140, 32, 700);

  // the QR carries her current booking, so it is renewed with every booking
  const qr = await qrDataUrl(next?.ref ? next.ref : `patient:${patient.id}`);
  const qrImg = await loadImage(qr).catch(() => null);
  const qrSize = 400;
  const qrX = W / 2 - qrSize / 2;
  const qrY = 600;
  ctx.strokeStyle = '#f0dbe4';
  ctx.lineWidth = 4;
  ctx.beginPath();
  roundRect(ctx, qrX - 18, qrY - 18, qrSize + 36, qrSize + 36, 36);
  ctx.stroke();
  if (qrImg) ctx.drawImage(qrImg, qrX, qrY, qrSize, qrSize);

  const boxY = 1044;
  if (next) {
    const boxH = 196;
    ctx.fillStyle = '#fdf2f7';
    ctx.beginPath();
    roundRect(ctx, 70, boxY, W - 140, boxH, 32);
    ctx.fill();

    let by = boxY + 58;
    ctx.fillStyle = rose;
    ctx.font = font(34, 800);
    ctx.fillText('موعدك القادم', W / 2, by);
    by += 58;
    // الحالة جنب نوع الزيارة على نفس السطر — مش تحت التاريخ
    ctx.fillStyle = ink;
    const statusLabel = cardStatus(next.status);
    const headline = statusLabel ? `${next.visit_name} · ${statusLabel}` : next.visit_name;
    fitText(ctx, headline, W / 2, by, W - 180, 42, 800);
    by += 56;
    ctx.fillStyle = rose;
    fitText(ctx, `${longDate(next.date)} · ${clock12(next.time)}`.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))), W / 2, by, W - 180, 36, 700);

    // its own line, with the room it needs, so nothing runs into the address
    ctx.fillStyle = plum;
    ctx.font = font(32, 700);
    ctx.fillText('برجاء الحضور قبل الموعد بربع ساعة', W / 2, 1398);
  } else {
    ctx.fillStyle = muted;
    ctx.font = font(36, 700);
    ctx.fillText('لا يوجد موعد قادم', W / 2, boxY + 50);
  }

  // footer
  ctx.fillStyle = muted;
  ctx.font = font(28);
  if (clinic.address) fitText(ctx, clinic.address, W / 2, 1440, W - 120, 28, 400);
  if (clinic.phone) fitText(ctx, clinic.phone.replace(/\D/g, ''), W / 2, 1486, W - 120, 28, 400);

  return canvas;
}

/** The file number as it prints on every card: a letter, a dash, the number. */
export function fileLabel(no: number | string | null | undefined): string {
  const n = Number(no);
  if (!n || Number.isNaN(n)) return String(no ?? '');
  const letters = ['A', 'B', 'C', 'D', 'E', 'F'];
  return `${letters[(n - 1) % letters.length]}-${n}`;
}

/** Splits text into lines that fit the width, shrinking the font until it fits in maxLines. */
function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, size: number, maxLines: number, weight: number): string[] {
  let px = size;
  for (let attempt = 0; attempt < 16; attempt += 1) {
    ctx.font = `700 ${px}px "Cairo", "Tajawal", system-ui, sans-serif`;
    const words = text.split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) current = candidate;
      else { if (current) lines.push(current); current = word; }
    }
    if (current) lines.push(current);
    if (lines.length <= maxLines || px <= 22) return lines;
    px -= 2;
  }
  return [text];
}

/** Draws one line, shrinking it if it is wider than the space it has. */
function fitText(ctx: CanvasRenderingContext2D, text: string, cx: number, y: number, maxWidth: number, size: number, weight: number) {
  let px = size;
  for (let i = 0; i < 16; i += 1) {
    ctx.font = `700 ${px}px "Cairo", "Tajawal", system-ui, sans-serif`;
    if (ctx.measureText(text).width <= maxWidth || px <= 20) break;
    px -= 2;
  }
  ctx.fillText(text, cx, y);
}

function drawInitial(ctx: CanvasRenderingContext2D, clinic: Clinic, x: number, y: number, size: number) {
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.beginPath();
  roundRect(ctx, x, y, size, size, 34);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.direction = 'rtl';
  ctx.font = `800 ${Math.round(size * 0.5)}px "Cairo", "Tajawal", system-ui, sans-serif`;
  const letter = (clinic.name || 'ع').trim().charAt(0);
  ctx.fillText(letter, x + size / 2, y + size * 0.68);
}


function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('bad image'));
    img.src = src;
  });
}

/** Blob → base64 خالص، اللي محتاجه Filesystem.writeFile. */
function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(new Error('تعذر قراءة الصورة'));
    reader.readAsDataURL(blob);
  });
}

async function canvasBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('تعذر تجهيز الصورة'))), 'image/png');
  });
}

export async function downloadCard(canvas: HTMLCanvasElement, patient: Patient): Promise<void> {
  const blob = await canvasBlob(canvas);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `كارت-${patient.file_no}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/**
 * Shares the card picture with WhatsApp. Android's share sheet carries the file
 * and the caption together; a wa.me link can only carry text, so when the share
 * sheet is not available the picture is saved first and the caption is opened in
 * WhatsApp, and the caller says so.
 */
export async function shareCard(canvas: HTMLCanvasElement, patient: Patient, caption: string, phone: string): Promise<'shared' | 'saved'> {
  const blob = await canvasBlob(canvas);
  const name = `كارت-${patient.file_no}.png`;

  // على الأندرويد: الصورة بتتحفظ في الكاش وبتتبعت من شيت المشاركة نفسه،
  // فالرسالة توصل بصورتها — لينك wa.me مش بيشيل صورة.
  if (Capacitor.isNativePlatform()) {
    try {
      const data = await blobToBase64(blob);
      const saved = await Filesystem.writeFile({ path: name, data, directory: Directory.Cache });
      await Share.share({ title: name, text: caption, files: [saved.uri], dialogTitle: 'إرسال كارت المريضة' });
      return 'shared';
    } catch {
      /* لو الشيت اتقفل أو حصل خطأ: بنكمل بطريقة الويب */
    }
  }

  const file = new File([blob], name, { type: 'image/png' });
  const nav = navigator as Navigator & { canShare?: (data: ShareData) => boolean };
  if (nav.share && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], text: caption });
      return 'shared';
    } catch {
      /* the user closed the sheet: fall through to saving */
    }
  }
  await downloadCard(canvas, patient);
  const digits = phone.replace(/\D/g, '');
  const international = digits.startsWith('0') ? `20${digits.slice(1)}` : digits;
  openWhatsApp(phone, caption);
  return 'saved';
}

/** On-screen preview of the same drawing, at screen size. */
/** حالة الحجز على الكارت بالعربي — ومهما وصلت خام بالإنجليزي بتتحول هنا. */
export function cardStatus(status: string | null | undefined): string {
  const key = String(status ?? '').trim();
  const map: Record<string, string> = {
    pending: 'قيد التنفيذ',
    booked: 'تم تأكيد الحجز',
    arrived: 'وصلت العيادة',
    in_room: 'في الكشف',
    done: 'خلصت',
    cancelled: 'ملغي',
  };
  return map[key] ?? key;
}

export function PatientCardView({ clinic, patient, next, plain = false }: { clinic: Clinic; patient: Patient; next: CardBooking | null; plain?: boolean }) {
  const [src, setSrc] = useState('');
  const toast = useToast();

  useEffect(() => {
    let alive = true;
    buildCardCanvas(clinic, patient, next)
      .then((canvas) => { if (alive) setSrc(canvas.toDataURL('image/png')); })
      .catch(() => { if (alive) setSrc(''); });
    return () => { alive = false; };
  }, [clinic, patient, next]);

  async function withCanvas(work: (canvas: HTMLCanvasElement) => Promise<void>) {
    try {
      const canvas = await buildCardCanvas(clinic, patient, next);
      await work(canvas);
    } catch (err) {
      toast((err as Error).message);
    }
  }

  const caption = [
    `كارت ${patient.name}`,
    next ? `موعدك: ${next.visit_name}` : '',
    next ? `${longDate(next.date)} · ${clock12(next.time)}` : '',
    clinic.name ? `في ${clinic.name}` : '',
    'برجاء الحضور قبل الموعد بربع ساعة',
  ].filter(Boolean).join('\n');

  return (
    <div className="stack">
      {src ? <img src={src} alt="كارت المريضة" style={{ width: '100%', borderRadius: 18, border: plain ? 'none' : '1px solid var(--line)' }} /> : null}
      {plain ? null : <div className="row" style={{ gap: 8 }}>
        <Button variant="ghost" block className="btn-sm" onClick={() => withCanvas((canvas) => downloadCard(canvas, patient))}>
          <Icon name="download" size={16} />تنزيل الكارت
        </Button>
        <Button variant="soft" block className="btn-sm" onClick={() => withCanvas(async (canvas) => {
          const result = await shareCard(canvas, patient, caption, patient.phone);
          if (result === 'saved') toast('اتحفظت الصورة — ارفقها في واتساب');
        })}>
          <Icon name="whatsapp" size={16} />إرسال واتساب
        </Button>
      </div>}
    </div>
  );
}
