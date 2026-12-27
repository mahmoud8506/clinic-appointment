/**
 * فتح واتساب برسالة جاهزة.
 * على الموبايل: واتساب بيزنس الأول (com.whatsapp.w4b)، ولو مش متسطّب
 * بنجرب واتساب العادي، ولو الاتنين مش موجودين بنرجع لرابط wa.me.
 * على الويب: wa.me زي ما هو.
 */
function international(phone: string): string {
  const digits = String(phone).replace(/\D/g, '');
  return digits.startsWith('0') ? `20${digits.slice(1)}` : digits;
}

export function whatsappUrl(phone: string, message: string): string {
  return `https://wa.me/${international(phone)}?text=${encodeURIComponent(message)}`;
}

function intentUrl(pkg: string, phone: string, message: string): string {
  return `intent://send?phone=${international(phone)}&text=${encodeURIComponent(message)}#Intent;scheme=whatsapp;package=${pkg};end`;
}

function isNative(): boolean {
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  return Boolean(cap?.isNativePlatform?.());
}

export function openWhatsApp(phone: string, message: string): void {
  const web = whatsappUrl(phone, message);
  if (!isNative()) {
    window.open(web, '_blank');
    return;
  }
  const stillHere = () => document.visibilityState === 'visible';
  try {
    window.location.href = intentUrl('com.whatsapp.w4b', phone, message);
  } catch {
    /* ignore: بنكمل للتجربة اللي بعدها */
  }
  window.setTimeout(() => {
    if (!stillHere()) return;
    try {
      window.location.href = intentUrl('com.whatsapp', phone, message);
    } catch {
      /* ignore */
    }
    window.setTimeout(() => {
      if (stillHere()) window.open(web, '_blank');
    }, 1200);
  }, 1200);
}
