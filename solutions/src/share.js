import { openSolutionShare, site } from '../../src/app/utils/solution-share.ts';

// Delegation keeps filtered, cloned cards and related reports shareable.
document.addEventListener('click', event => {
  const button = event.target.closest('button[data-share]');
  if (!button) return;
  const card = button.closest('.card-shell');
  const entry = button.closest('.dd-s');
  const heading = card?.querySelector('.card-title') || entry?.querySelector('h3') || document.querySelector('.doc h1');
  const path = card ? card.querySelector('a.card').pathname : location.pathname;
  openSolutionShare({
    url: site + path + (entry ? '#' + encodeURIComponent(entry.id) : ''),
    title: heading.textContent.trim(),
    image: (card ? card.querySelector('.card-cover img') : document.querySelector('.doc-cover img'))?.src,
    dark: document.documentElement.dataset.theme === 'dark',
  });
});
