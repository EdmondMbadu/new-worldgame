// Order one solution’s requests newest first using a single Firestore field.
export const studioPrefix = (id: string) => encodeURIComponent(id) + ':';

export function studioMetadata(solutionId: string | undefined, title: string, byline: string, fr: boolean, time = Date.now()) {
  return solutionId ? {
    solutionId,
    solutionTitle: title,
    byline: byline || '',
    fr: !!fr,
    launchOrder: studioPrefix(solutionId) + new Date(time).toISOString(),
  } : {};
}
