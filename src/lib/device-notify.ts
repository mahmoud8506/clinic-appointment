import { Capacitor } from '@capacitor/core';
import { bookingsRepo } from '../data/repo';

/**
 * إشعارات الموبايل (APK): إشعار حقيقي في شريط الموبايل، وجدولة واحدة قبل
 * الموعد بساعتين. على المتصفح مفيش جدولة — التنبيه بيفضل في صفحة التنبيهات،
 * ولو المتصفح سامح بإشعار فوري بيتبعت ساعتها.
 */
type Plugin = Awaited<typeof import('@capacitor/local-notifications')>['LocalNotifications'];

let plugin: Plugin | null = null;
let channelReady = false;

export function isDevice(): boolean {
  return Capacitor.isNativePlatform();
}

async function get(): Promise<Plugin | null> {
  if (!isDevice()) return null;
  if (plugin) return plugin;
  try {
    const mod = await import('@capacitor/local-notifications');
    plugin = mod.LocalNotifications;
  } catch {
    return null;
  }
  if (!channelReady) {
    channelReady = true;
    try {
      await plugin.requestPermissions();
    } catch {
      /* المريضة رفضت أو النظام مش سامح — التنبيه بيفضل في الصفحة */
    }
    try {
      await plugin.createChannel({
        id: 'clinic',
        name: 'تنبيهات العيادة',
        description: 'تأكيد الحجز وتذكير قبل الموعد',
        importance: 5,
        visibility: 1,
      });
    } catch {
      /* القناة بتتعمل مرة واحدة على أندرويد 8+ */
    }
  }
  return plugin;
}

/** إشعار فوري على الموبايل. على المتصفح: إشعار المتصفح لو سامح. */
export async function notifyNow(id: number, title: string, body: string): Promise<void> {
  const local = await get();
  if (local) {
    try {
      await local.schedule({ notifications: [{ id, title, body, channelId: 'clinic' }] });
      return;
    } catch {
      /* لو الجدولة فشلت، بنكمل بالتنبيه اللي في الصفحة */
    }
  }
  if (typeof window !== 'undefined' && 'Notification' in window) {
    try {
      if (Notification.permission === 'granted') new Notification(title, { body });
      else if (Notification.permission !== 'denied') {
        const granted = await Notification.requestPermission();
        if (granted === 'granted') new Notification(title, { body });
      }
    } catch {
      /* المتصفح قافل الإشعارات */
    }
  }
}

/** معرّف ثابت لإشعار الجدولة: يمنع التكرار ويسمح بالإلغاء. */
function reminderId(bookingId: number): number {
  return 500000 + bookingId;
}

/** بيجدول تذكير «قبل الموعد بساعتين» لكل حجز مؤكد، ويلغي اللي اتأجل أو اتلغي. */
export async function syncReminders(patientId: number): Promise<void> {
  const local = await get();
  if (!local) return;
  const rows = await bookingsRepo.forPatient(patientId);
  const wanted = new Map<number, { at: Date; title: string; body: string }>();
  for (const b of rows) {
    if (b.status === 'pending' || b.status === 'cancelled' || b.status === 'done') continue;
    const when = new Date(`${b.date}T${b.time}:00`);
    const at = new Date(when.getTime() - 120 * 60 * 1000);
    if (at.getTime() <= Date.now()) continue;
    wanted.set(reminderId(b.id), {
      at,
      title: 'فاضل ساعتين على موعدك',
      body: `${b.ref} · ${b.visit_name} · ${b.time}`,
    });
  }
  const pending = await local.getPending().catch(() => ({ notifications: [] as Array<{ id: number }> }));
  const live = new Set((pending.notifications ?? []).map((n) => n.id));
  const toDrop = [...live].filter((id) => id >= 500000 && !wanted.has(id));
  if (toDrop.length) await local.cancel({ notifications: toDrop.map((id) => ({ id })) }).catch(() => undefined);
  const toAdd = [...wanted.entries()]
    .filter(([id]) => !live.has(id))
    .map(([id, item]) => ({
      id,
      title: item.title,
      body: item.body,
      channelId: 'clinic',
      schedule: { at: item.at, allowWhileIdle: true },
    }));
  if (toAdd.length) await local.schedule({ notifications: toAdd }).catch(() => undefined);
}

/** بيلغي تذكير حجز واحد (اتلغى أو اتحرك). */
export async function cancelReminder(bookingId: number): Promise<void> {
  const local = await get();
  if (!local) return;
  await local.cancel({ notifications: [{ id: reminderId(bookingId) }] }).catch(() => undefined);
}
