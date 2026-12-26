/** Reads an image file, crops it square and returns a small data URL for the logo. */
export function readLogo(file: File, max = 256): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('تعذر قراءة الملف'));
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => reject(new Error('الملف ليس صورة'));
      image.onload = () => {
        const side = Math.min(image.width, image.height);
        const canvas = document.createElement('canvas');
        canvas.width = max;
        canvas.height = max;
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('تعذر تجهيز الصورة'));
        ctx.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, max, max);
        // PNG keeps a transparent background transparent; a JPEG would turn it black.
        const png = canvas.toDataURL('image/png');
        if (png.length <= 400_000) return resolve(png);
        const flat = document.createElement('canvas');
        flat.width = max;
        flat.height = max;
        const fctx = flat.getContext('2d');
        if (!fctx) return resolve(png);
        fctx.fillStyle = '#ffffff';
        fctx.fillRect(0, 0, max, max);
        fctx.drawImage(canvas, 0, 0);
        resolve(flat.toDataURL('image/jpeg', 0.9));
      };
      image.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function downloadFile(name: string, content: string | Uint8Array, type = 'text/plain'): void {
  const blob = new Blob([content as BlobPart], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
