import { getLanguage } from './locale';

// Build invite links from scratch so story checkpoints and challenges stay private.
export function menuPath(race: string | null = null) {
  const params = new URLSearchParams();
  if (race !== null) params.set('race', race);
  params.set('lang', getLanguage());
  if (import.meta.env.DEV && new URLSearchParams(location.search).has('mock')) params.set('mock', '');
  return `${location.pathname}?${params}`;
}
