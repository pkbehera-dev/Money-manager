export async function compressIconFromUrl(url: string, size = 64): Promise<string> {
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('data:image/')) return trimmed;

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';

    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(trimmed);
          return;
        }
        ctx.clearRect(0, 0, size, size);
        ctx.drawImage(img, 0, 0, size, size);
        const compressed = canvas.toDataURL('image/webp', 0.75);
        resolve(compressed);
      } catch {
        // Fallback to original URL if canvas is tainted by CORS
        resolve(trimmed);
      }
    };

    img.onerror = () => {
      resolve(trimmed);
    };

    img.src = trimmed;
  });
}
