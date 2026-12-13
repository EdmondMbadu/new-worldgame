export interface DraftSnapshot {
  key: string;
  time: number;
  html: string;
}

// Scoped to a browser tab. Do not send history to Firestore, embed image data,
// or let a full/disabled storage area interfere with saving to the team.
export class AnswerHistory {
  private readonly storageKey: string;
  private entries: DraftSnapshot[] = [];
  constructor(uid: string, solution: string) {
    this.storageKey = uid && solution ? 'gsl:drafts:' + JSON.stringify([uid, solution]) : '';
    if (!this.storageKey) return;
    try {
      const rows = JSON.parse(sessionStorage.getItem(this.storageKey) || '[]');
      if (Array.isArray(rows))
        this.entries = rows.filter(
          (row) => typeof row?.key === 'string' && Number.isFinite(row.time) && typeof row.html === 'string',
        );
    } catch {
      /* Keep an in-memory history if browser storage is unavailable. */
    }
  }

  list(key: string) {
    return this.entries.filter((item) => item.key === key);
  }

  record(key: string, html: string, checkpoint = false) {
    if (!key || !html || html.length > 300_000 || /(?:data:image\/|src=["']blob:)/i.test(html)) return;
    const time = Date.now();
    const recent = this.entries.find((item) => item.key === key);
    if (recent?.html === html) return;
    // Coalesce autosaves within a minute, retaining the previous checkpoint.
    if (!checkpoint && recent && time - recent.time < 60_000 && this.list(key).length > 1) {
      this.entries.splice(this.entries.indexOf(recent), 1);
    }
    this.entries.unshift({ key, time, html });
    let size = 0;
    this.entries = this.entries.slice(0, 24).filter((item) => (size += item.html.length) <= 600_000);
    if (!this.storageKey) return;
    try {
      sessionStorage.setItem(this.storageKey, JSON.stringify(this.entries));
    } catch {
      /* Memory only for this step. */
    }
  }
}
