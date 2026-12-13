export const INFOGRAPHIC_DIRECTION_LIMIT = 600;

export function infographicDirection(value: unknown): string {
  return typeof value === 'string' ? value.trim().slice(0, INFOGRAPHIC_DIRECTION_LIMIT) : '';
}
