const DEFAULT_PALETTE = {
  bg: 'rgba(24, 24, 27, 0.9)',
  border: 'rgba(255, 255, 255, 0.12)',
  accent: '#f97316',
  trackText: '#ffffff',
  artistText: 'rgba(244, 244, 245, 0.85)',
};

export function extractAlbumPalette(imageUrl) {
  if (!imageUrl) return Promise.resolve(DEFAULT_PALETTE);

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';

    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 16;
        canvas.height = 16;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(DEFAULT_PALETTE);

        ctx.drawImage(img, 0, 0, 16, 16);
        const { data } = ctx.getImageData(0, 0, 16, 16);

        let rSum = 0;
        let gSum = 0;
        let bSum = 0;
        let count = 0;

        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const a = data[i + 3];
          if (a < 128) continue;

          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          // Skip near-black and near-white pixels for richer color
          if (max < 25 || min > 235) continue;

          // Weight more saturated pixels higher
          const weight = 1 + (max - min) / 64;
          rSum += r * weight;
          gSum += g * weight;
          bSum += b * weight;
          count += weight;
        }

        if (count === 0) return resolve(DEFAULT_PALETTE);

        const r = Math.round(rSum / count);
        const g = Math.round(gSum / count);
        const b = Math.round(bSum / count);

        // Deep rich background for high contrast
        const bgR = Math.max(18, Math.round(r * 0.45));
        const bgG = Math.max(18, Math.round(g * 0.45));
        const bgB = Math.max(18, Math.round(b * 0.45));

        // Bright vibrant accent for progress pill
        const accR = Math.min(255, Math.round(r * 1.15 + 25));
        const accG = Math.min(255, Math.round(g * 1.15 + 25));
        const accB = Math.min(255, Math.round(b * 1.15 + 25));

        // Soft light-tinted text
        const txtR = Math.min(255, Math.round(r * 0.45 + 175));
        const txtG = Math.min(255, Math.round(g * 0.45 + 175));
        const txtB = Math.min(255, Math.round(b * 0.45 + 175));

        resolve({
          bg: `rgba(${bgR}, ${bgG}, ${bgB}, 0.92)`,
          border: `rgba(${accR}, ${accG}, ${accB}, 0.35)`,
          accent: `rgb(${accR}, ${accG}, ${accB})`,
          trackText: `rgb(${txtR}, ${txtG}, ${txtB})`,
          artistText: `rgba(${txtR}, ${txtG}, ${txtB}, 0.82)`,
        });
      } catch {
        resolve(DEFAULT_PALETTE);
      }
    };

    img.onerror = () => resolve(DEFAULT_PALETTE);
    img.src = imageUrl;
  });
}

