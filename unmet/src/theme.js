// Light and dark themes, shared by Unmet and Everyone. The choice is stored
// once for both pages; until a visitor picks one, the page follows the
// device's own setting. A one-line script in each page's <head> (index.html,
// everyone/page.html) applies the stored theme before first paint, so there
// is no flash of the wrong one. Keep the key below in step with it.
export const THEME_KEY = 'gsl.theme';
const system = matchMedia('(prefers-color-scheme: light)');
const saved = () => { try { const v = localStorage.getItem(THEME_KEY); return v === 'light' || v === 'dark' ? v : null; } catch { return null; } };
export const currentTheme = () => document.documentElement.dataset.theme || saved() || (system.matches ? 'light' : 'dark');

const SUN = '<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true"><circle cx="8" cy="8" r="3.2"/><path d="M8 .8v2M8 13.2v2M.8 8h2M13.2 8h2M2.9 2.9l1.4 1.4M11.7 11.7l1.4 1.4M2.9 13.1l1.4-1.4M11.7 4.3l1.4-1.4"/></svg>';
const MOON = '<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true"><path d="M13.6 10.2A6 6 0 0 1 5.8 2.4a6 6 0 1 0 7.8 7.8Z"/></svg>';

/**
 * Wires a button that switches theme. `labels` gives the button's words for
 * each target theme; onChange runs after the page's colours have changed.
 */
export function themeToggle(button, { onChange, labels = { light: 'Light', dark: 'Dark' } } = {}) {
  const paint = () => {
    const to = currentTheme() === 'light' ? 'dark' : 'light';
    button.innerHTML = `${to === 'light' ? SUN : MOON}<span>${labels[to]}</span>`;
    button.setAttribute('aria-label', to === 'light' ? 'Switch to light mode' : 'Switch to dark mode');
    button.title = button.getAttribute('aria-label');
  };
  const apply = (theme, store) => {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue('--bg').trim());
    if (store) { try { localStorage.setItem(THEME_KEY, theme); } catch { /* private mode */ } }
    paint();
    onChange?.(theme);
  };
  button.addEventListener('click', () => apply(currentTheme() === 'light' ? 'dark' : 'light', true));
  // Follow the device while the visitor has not chosen.
  system.addEventListener?.('change', (e) => { if (!saved()) apply(e.matches ? 'light' : 'dark', false); });
  apply(currentTheme(), false);
  return { relabel: (next) => { labels = next; paint(); } };
}
