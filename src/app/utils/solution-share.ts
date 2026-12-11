// Shared by the Angular readers and the standalone library (bundled with esbuild).
export const site = 'https://globalsolutionlab.com';
export type ReaderPath = '/solution-view' | '/solution-preview';
export function communityShareUrl(reader: ReaderPath, id: string) {
  return site + '/share' + reader + '/' + encodeURIComponent(id);
}

export function shareDestinations(title: string, url: string) {
  const link = encodeURIComponent(url);
  const subject = encodeURIComponent(title);
  const tweet = Array.from(title);
  const text = tweet.length > 120 ? tweet.slice(0, 119).join('') + '…' : title;
  return {
    X: 'https://twitter.com/intent/tweet?url=' + link + '&text=' + encodeURIComponent(text),
    Facebook: 'https://www.facebook.com/sharer/sharer.php?u=' + link,
    LinkedIn: 'https://www.linkedin.com/sharing/share-offsite/?url=' + link,
    WhatsApp: 'https://wa.me/?text=' + subject + '%0A' + link,
    Email: 'mailto:?subject=' + subject + '&body=' + link,
  };
}

const icons = {
  X: '<path d="M2 2h6.2l5.2 7L19.5 2h2.2l-7.3 8.3L22 22h-6.1l-5.7-7.7L3.5 22H1.3l7.9-9L2 2Zm3.3 1.7 11.5 16.6h2L7.4 3.7Z"/>',
  Facebook: '<path d="M14 23v-10h3.4l.6-4H14V6.5c0-1.2.5-2 2.1-2H18V1.1C17 1 16 1 15 1c-3.3 0-5.4 2-5.4 5.5V9H6v4h3.6v10Z"/>',
  LinkedIn: '<circle cx="4.5" cy="4.5" r="2.3"/><path d="M2.5 9h4v13h-4zM9 9h4v1.8C14 9.2 15.4 8.6 17 8.6c4 0 5 2.4 5 6V22h-4v-6.6c0-1.9-.3-3.4-2.4-3.4-2 0-2.6 1.6-2.6 3.4V22H9Z"/>',
  WhatsApp: '<path fill="none" stroke="currentColor" stroke-width="1.8" d="M4 17a9.5 9.5 0 1 1 3.5 3.3L2 22Z"/><path d="M8 6.5c-.6.3-1.5 1.4-1.5 2.5 0 3.6 5.6 9 9.2 8.2 1.5-.4 2.1-1.8 1.9-2.5l-3-1.5-1.3 1.5c-1.4-.4-3.6-2.4-4-3.8l1.1-1.4-1.2-3Z"/>',
  Email: '<g fill="none" stroke="currentColor" stroke-width="1.7"><rect x="2" y="4.5" width="20" height="15" rx="3"/><path d="m3 6 9 7 9-7"/></g>',
};

interface ShareDetails {
  title: string;
  url: string;
  image?: string;
  french?: boolean;
  dark?: boolean;
  onShare?: () => void;
}

export function openSolutionShare({ title, url, image, french, dark, onShare }: ShareDetails) {
  const t = (en: string, fr: string) => french ? fr : en;
  const dialog = document.createElement('dialog');
  dialog.className = 'gsl-share';
  dialog.lang = french ? 'fr' : 'en';
  dialog.classList.toggle('night', dark ?? document.documentElement.classList.contains('dark'));
  dialog.setAttribute('aria-labelledby', 'gsl-share-heading');
  dialog.setAttribute('aria-describedby', 'gsl-share-title');
  // This template only contains constants. Insert report text and URLs via DOM properties.
  dialog.innerHTML = `
    <header><h2 id="gsl-share-heading">${t('Share this solution','Partager cette solution')}</h2>
      <button type="button" autofocus aria-label="${t('Close','Fermer')}">×</button></header>
    <div class="gsl-preview"><img alt="" width="84" height="84">
      <div><small>Global Solutions Lab</small><strong id="gsl-share-title"></strong></div></div>
    <nav aria-label="${t('Share via','Partager via')}"></nav>
    <div class="gsl-link"><input readonly aria-label="${t('Solution link','Lien de la solution')}">
      <button type="button">${t('Copy link','Copier le lien')}</button></div>
    <p role="status"></p>`;
  const nav = dialog.querySelector('nav')!;
  const input = dialog.querySelector('input')!;
  const status = dialog.querySelector('p')!;
  const img = dialog.querySelector('img')!;
  img.onerror = () => img.remove();
  img.src = image || '/assets/img/community/valley-800.webp';
  dialog.querySelector('strong')!.textContent = title;
  input.value = url;
  input.onclick = () => input.select();
  dialog.querySelector('header button')!.addEventListener('click', () => dialog.close());
  dialog.onclick = e => {
    if (e.target !== dialog) return;
    const box = dialog.getBoundingClientRect();
    if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) dialog.close();
  };
  dialog.onclose = () => dialog.remove();
  const links = shareDestinations(title, url);
  for (const key of Object.keys(links) as Array<keyof typeof links>) {
    const a = document.createElement('a');
    a.href = links[key];
    if (key !== 'Email') a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.dataset['network'] = key;
    a.innerHTML = `<span><svg width="21" height="21" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${icons[key]}</svg></span>`;
    a.append(key === 'Email' ? t('Email', 'E-mail') : key);
    a.onclick = () => onShare?.();
    nav.append(a);
  }
  const selectLink = () => {
    input.focus();
    input.select();
    status.textContent = t('Copy the selected link to share it.', 'Copiez le lien sélectionné pour le partager.');
  };
  dialog.querySelector('.gsl-link button')!.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(url); }
    catch { selectLink(); return; }
    status.textContent = t('Link copied.', 'Lien copié.');
    onShare?.();
  });
  if (typeof navigator.share === 'function') {
    const more = document.createElement('button');
    more.type = 'button';
    more.className = 'gsl-more';
    more.textContent = t('More sharing options…', 'Autres options de partage…');
    more.onclick = async () => {
      try { await navigator.share({ title, url }); }
      catch (e) {
        if (!(e instanceof Error && e.name === 'AbortError')) selectLink();
        return;
      }
      onShare?.();
      dialog.close();
    };
    dialog.append(more);
  }
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}
