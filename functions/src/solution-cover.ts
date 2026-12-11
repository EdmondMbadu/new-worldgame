// Keep community cards and social previews on the same artwork.
type CoverSource = {
  image?: unknown; category?: unknown; solutionArea?: unknown;
  title?: string; solutionId?: string;
};

export function communityCover(item: CoverSource): string {
  const source = typeof item.image === 'string' ? item.image : '';
  let cover = source;
  if (source.includes('solution-images%2F')) {
    const path = source.split('?')[0];
    if (path.endsWith('Electrifying%20Health%20Care%20clinics%20in%20the%20.jpg')) cover = '/assets/img/community/2520.webp';
    else if (path.endsWith('Electrifying%20Africa%20Through%20Healthcare-%20.jpg')) cover = '/assets/img/community/2480.webp';
    else if (path.endsWith('%2Fclimate.webp')) cover = '/assets/img/community/climate.webp';
    else if (path.endsWith('%2Fregneration.webp')) cover = '/assets/img/community/1908.webp';
    else if (path.endsWith('%2Fclimacts.webp')) cover = '/assets/img/community/1902.webp';
  }
  return cover || fallbackCover(item);
}

export function fallbackCover(item: CoverSource): string {
  const subject = [item.category, item.solutionArea, item.title].join(' ').toLowerCase();
  const theme = /education|school|student/.test(subject) ? 'education'
    : /water|river|ocean/.test(subject) ? 'water'
    : /farm|food|agricultur/.test(subject) ? 'food'
    : /health|clinic|medical/.test(subject) ? 'health'
    : /power|energy|solar/.test(subject) ? 'energy'
    : /climate|environment/.test(subject) ? 'climate' : defaultCoverTheme(item);
  return '/assets/img/community/' + theme + '.webp';
}

function defaultCoverTheme(item: CoverSource): string {
  const themes = ['climate', 'education', 'water', 'food', 'health', 'energy'];
  const key = item.solutionId || item.title || '';
  const index = Array.from(key).reduce((total, letter) => total + letter.charCodeAt(0), 0);
  return themes[index % themes.length];
}
