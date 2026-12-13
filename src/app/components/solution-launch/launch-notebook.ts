import { Entry, Lead, leadKey, Letter, Notebook, lanes, stages } from './launch';

export class LaunchNotebook {
  data: Notebook = {entries: []};
  error = '';
  private key = '';
  private index = new Map<string, Entry>();
  private load(book: Notebook) {
    this.data = book;
    this.index = new Map(book.entries.map(entry => [leadKey(entry.lead), entry]));
  }
  find(lead: Lead) { return this.index.get(leadKey(lead)); }

  open(uid: string, solutionId: string) {
    this.key = uid && solutionId ? 'gsl:launch:1:' + encodeURIComponent(uid) + ':' + encodeURIComponent(solutionId) : '';
    this.load({entries: []});
    this.error = '';
    this.reload();
  }
  reload() {
    if (!this.key) return;
    try {
      const raw = localStorage.getItem(this.key);
      const book = raw ? JSON.parse(raw) : {entries: []};
      if (!Array.isArray(book.entries) || book.entries.some((e: Entry) =>
        !e?.lead?.name || !lanes.includes(e.lead.lane) || !stages.includes(e.stage))) throw new Error();
      this.load(book);
      this.error = '';
    } catch {
      this.error = 'Your saved list couldn’t be read. Allow browser storage and try again.';
    }
  }
  onStorage(event: StorageEvent) {
    if (event.key === this.key || !event.key) this.reload();
  }
  private write(update: (book: Notebook) => Notebook) {
    if (!this.key) return false;
    this.reload();
    if (this.error) return false;
    const next = update(this.data);
    try {
      localStorage.setItem(this.key, JSON.stringify(next));
      this.load(next);
      return true;
    } catch {
      this.error = 'Couldn’t save in this browser. Check available space or copy your work before leaving.';
      return false;
    }
  }
  save(entry: Entry) {
    const key = leadKey(entry.lead);
    return this.write(book => ({...book, entries: [entry, ...book.entries.filter(e => leadKey(e.lead) !== key)]}));
  }
  remove(entry: Entry) {
    return this.write(book => ({...book, entries: book.entries.filter(e => leadKey(e.lead) !== leadKey(entry.lead))}));
  }
  saveArticle(article: Letter) {
    return this.write(book => ({...book, article}));
  }
}
