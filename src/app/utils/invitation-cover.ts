import { communityCover, fallbackCover } from '../../../functions/src/solution-cover';
import { Solution } from '../models/solution';

export function invitationCover(solution: Solution) {
  const title = solution.title || '';
  const fallback = /compost|food waste|gaspillage alimentaire/i.test(title)
    ? '/assets/img/community/1902.webp'
    : /poverty|pauvreté/i.test(title)
      ? '/assets/img/community/valley-800.webp'
      : fallbackCover(solution);
  const image =
    solution.image && solution.image !== '/assets/img/generic.webp' ? communityCover(solution) : fallback;
  return { image, fallback };
}
