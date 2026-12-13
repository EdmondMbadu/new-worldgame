export async function studioPhoto(src: string, maxPixels = 1500) {
  if (!/^(?:https?:|blob:|data:image\/|\/|assets\/)/i.test(src)) return;
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.referrerPolicy = 'no-referrer';
  const timer = window.setTimeout(() => image.src = '', 10000);
  try {
    image.src = src;
    await image.decode();
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, maxPixels / Math.max(image.naturalWidth, image.naturalHeight));
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d')!;
    context.fillStyle = 'white';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', .9));
    if (!blob) return;
    return { data: new Uint8Array(await blob.arrayBuffer()), w: image.naturalWidth, h: image.naturalHeight };
  } catch {
    return;
  } finally {
    clearTimeout(timer);
  }
}

// Only reuse the public logo. Content images must reflect the current draft.
let logo: ReturnType<typeof studioPhoto> | undefined;
export function studioLogo() {
  return logo ??= studioPhoto('/assets/img/gsl-logo.png', 96).then(photo => {
    if (!photo) logo = undefined;
    return photo;
  });
}

// Parse into an inert template. The only resources loaded are the pictures we
// actually embed, with a small concurrency limit for long, photo-heavy drafts.
export async function prepareStudioContent(html: string) {
  const template = document.createElement('template');
  template.innerHTML = html;
  const root = template.content;
  const photos = new Map<string, Awaited<ReturnType<typeof studioPhoto>>>();
  const sources = [...new Set(Array.from(root.querySelectorAll('img'), img => img.getAttribute('src') || ''))];
  async function loadPhotos() {
    while (sources.length) {
      const src = sources.shift()!;
      photos.set(src, await studioPhoto(src));
    }
  }
  await Promise.all([loadPhotos(), loadPhotos(), loadPhotos()]);
  return {root, photos, missingImages: [...photos.values()].filter(image => !image).length};
}

export type StudioContent = Awaited<ReturnType<typeof prepareStudioContent>>;
