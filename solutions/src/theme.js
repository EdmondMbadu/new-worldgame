// Light and dark, shared with /unmet and /everyone through the same storage key.
// The page's <head> applies the stored theme before first paint.
const KEY = 'gsl.theme';
const system = matchMedia('(prefers-color-scheme: dark)');
const saved = () => { try { const v = localStorage.getItem(KEY); return v === 'light' || v === 'dark' ? v : null; } catch { return null; } };
const current = () => document.documentElement.dataset.theme || saved() || (system.matches ? 'dark' : 'light');

const SUN = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true"><circle cx="8" cy="8" r="3.2"/><path d="M8 .8v2M8 13.2v2M.8 8h2M13.2 8h2M2.9 2.9l1.4 1.4M11.7 11.7l1.4 1.4M2.9 13.1l1.4-1.4M11.7 4.3l1.4-1.4"/></svg>';
const MOON = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true"><path d="M13.6 10.2A6 6 0 0 1 5.8 2.4a6 6 0 1 0 7.8 7.8Z"/></svg>';

export function themeToggle(button) {
  if (!button) return;
  const paint = () => {
    const to = current() === 'light' ? 'dark' : 'light';
    button.innerHTML = to === 'light' ? SUN : MOON;
    button.setAttribute('aria-label', `Switch to ${to} mode`);
    button.title = `Switch to ${to} mode`;
  };
  const apply = (theme, store) => {
    document.documentElement.dataset.theme = theme;
    if (store) { try { localStorage.setItem(KEY, theme); } catch { /* private mode */ } }
    paint();
  };
  button.addEventListener('click', () => {
    const next = current() === 'light' ? 'dark' : 'light';
    if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(() => apply(next, true));
    else apply(next, true);
  });
  system.addEventListener?.('change', (e) => { if (!saved()) apply(e.matches ? 'dark' : 'light', false); });
  paint();
}
