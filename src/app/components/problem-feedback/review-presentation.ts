import { Solution } from '../../models/solution';
import { fallbackCover } from '../../../../functions/src/solution-cover';

export const evaluationCriteria = [
  'achievable',
  'feasible',
  'ecological',
  'economical',
  'equitable',
  'understandable',
] as const;

export function coverFailed(event: Event, solution: Solution) {
  const image = event.target as HTMLImageElement;
  const fallback = fallbackCover(solution);
  if (image.getAttribute('src') === fallback) image.hidden = true;
  else image.src = fallback;
}

export function reviewDate(value?: string): Date | null {
  if (!value || typeof value !== 'string') return null;
  const parts = value.match(/^(\d{1,2})-(\d{1,2})-(\d{4})(?:-(\d+)-(\d+))?/);
  const date = parts
    ? new Date(+parts[3], +parts[1] - 1, +parts[2], Number(parts[4] || 0), Number(parts[5] || 0))
    : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function goalNumbers(solution: Solution) {
  return [
    ...new Set(
      (Array.isArray(solution.sdgs) ? solution.sdgs : [])
        .map((label) => Number(String(label).match(/^(?:SDG\s*)?(\d+)/i)?.[1]))
        .filter((n) => n >= 1 && n <= 17),
    ),
  ];
}
