import QRCode from 'qrcode';

/** Renders a QR code as an SVG data URL (works offline in the APK). */
export async function qrDataUrl(text: string): Promise<string> {
  return QRCode.toDataURL(text, {
    errorCorrectionLevel: 'M',
    margin: 1,
    width: 420,
    color: { dark: '#6A1B9A', light: '#FFFFFF' },
  });
}
