import { ChangeDetectorRef, Component, ElementRef, EventEmitter, Input, Output, ViewChild } from '@angular/core';
import { SolutionAlignmentPipe } from '../../utils/solution-text-alignment';
import {
  StrategyReviewConflict,
  StrategyReviewResolution,
  StrategyReviewStepKey,
  resolveStrategyReviewConflict,
  strategyReviewPlainText,
  stripLeadingStepHeading,
} from '../../utils/strategy-review-sync';

export interface ReviewChoices {
  draft: string;
  sourceHash: string;
  decisions: Partial<Record<StrategyReviewStepKey, StrategyReviewResolution>>;
  result: string;
}

function excerpt(html: string) {
  const body = stripLeadingStepHeading(html);
  const text = strategyReviewPlainText(body).replace(/\s+/g, ' ');
  const hasMedia = /<(?:img|video|audio|iframe|table|figure)\b/i.test(body);
  return {
    body,
    summary: text.length > 155 ? text.slice(0, 152).trimEnd() + '…' : text,
    long: text.length > 155 || hasMedia || /<(?:a|ul|ol)\b/i.test(body),
  };
}

function describe(conflict: StrategyReviewConflict) {
  const { currentDraftHtml, currentSourceHtml, changedSourceHtml } = conflict;
  return {
    conflict,
    adding: !currentDraftHtml && !!currentSourceHtml,
    removing: !currentSourceHtml,
    questions: conflict.changedAnswerKeys.map(key => key.split('-')[1]).filter(Boolean).join(', '),
    draft: excerpt(currentDraftHtml),
    source: excerpt(currentSourceHtml),
    changes: excerpt(changedSourceHtml),
    expanded: false,
  };
}

@Component({
  selector: 'app-strategy-updates',
  standalone: true,
  imports: [SolutionAlignmentPipe],
  templateUrl: './strategy-updates.component.html',
  styleUrl: './strategy-updates.component.css',
})
export class StrategyUpdatesComponent {
  @Input() fr = false;
  @Input() busy = false;
  @Output() apply = new EventEmitter<ReviewChoices>();
  @ViewChild('dialog', {static: true}) private dialog!: ElementRef<HTMLDialogElement>;
  @ViewChild('body', {static: true}) private body!: ElementRef<HTMLElement>;
  rows: ReturnType<typeof describe>[] = [];
  decisions: ReviewChoices['decisions'] = {};
  private draft = '';
  private sourceHash = '';
  preview: string | null = null;
  error = '';
  stale = false;

  constructor(private cd: ChangeDetectorRef) {}

  get isOpen() { return this.dialog.nativeElement.open; }
  get count() { return Object.keys(this.decisions).length; }
  get onlyAdditions() { return this.rows.every(row => row.adding); }
  get allKept() { return this.rows.every(row => this.decisions[row.conflict.stepKey] === 'keep-review'); }

  open(draft: string, sourceHash: string, conflicts: StrategyReviewConflict[]) {
    this.rows = conflicts.map(describe);
    this.draft = draft;
    this.sourceHash = sourceHash;
    this.error = '';
    this.stale = false;
    this.preview = null;
    this.decisions = {};
    // Only additions get a default. Replacing or removing writing always requires a choice.
    for (const row of this.rows) {
      if (row.adding) this.decisions[row.conflict.stepKey] = 'use-steps';
    }
    this.cd.detectChanges();
    this.dialog.nativeElement.showModal();
    this.body.nativeElement.scrollTop = 0;
  }

  close() {
    this.dialog.nativeElement.close();
    this.rows = [];
    this.draft = '';
    this.preview = null;
    this.decisions = {};
  }

  invalidate() {
    if (!this.isOpen) return;
    this.stale = true;
    this.error = this.fr
      ? 'Le travail de l’équipe a changé. Fermez cette fenêtre et vérifiez la dernière version.'
      : 'The team updated this work. Close this window and review the latest version.';
  }

  choose(key: StrategyReviewStepKey, choice: StrategyReviewResolution) {
    this.decisions[key] = choice;
    this.error = '';
  }

  keepAll() {
    for (const row of this.rows) this.choose(row.conflict.stepKey, 'keep-review');
  }

  private result(): string {
    return this.rows.reduce((draft, {conflict}) => {
      const choice = this.decisions[conflict.stepKey];
      return choice ? resolveStrategyReviewConflict(draft, conflict, choice) : draft;
    }, this.draft);
  }

  togglePreview() {
    this.preview = this.preview === null ? this.result() : null;
    this.body.nativeElement.scrollTop = 0;
    this.body.nativeElement.focus({ preventScroll: true });
  }

  get saveLabel() {
    if (this.busy) return this.fr ? 'Enregistrement…' : 'Saving…';
    if (this.allKept) return this.fr ? 'Garder mon brouillon' : 'Keep my draft';
    if (this.onlyAdditions) {
      const added = Object.values(this.decisions).filter(choice => choice === 'use-steps').length;
      if (added === 1) return this.fr ? 'Ajouter la section' : 'Add section';
      return this.fr ? 'Ajouter ' + added + ' sections' : 'Add ' + added + ' sections';
    }
    return this.fr ? 'Enregistrer mes choix' : 'Save choices';
  }

  save() {
    if (this.busy || !this.count || this.stale) return;
    this.error = '';
    this.apply.emit({
      draft: this.draft,
      sourceHash: this.sourceHash,
      decisions: {...this.decisions},
      result: this.preview ?? this.result(),
    });
  }
}
