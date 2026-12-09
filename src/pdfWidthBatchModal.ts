import { App, Modal } from 'obsidian';
import { formatPdfSize } from './pdfSize';
import { collectPdfWidthOccurrences, type PdfWidthOccurrence } from './pdfWidthEditing';
import { planPdfWidthBatch, type PdfWidthBatchMode, type PdfWidthBatchPlan } from './pdfWidthBatch';

const PAGE_SIZE = 50;
const STATUS_TEXT = {
  change: 'Change', unchanged: 'Already this width',
  excluded: 'Skipped: already has a width', protected: 'Skipped: empty, text or unsupported alias',
};

/** One snapshot-backed preview. Ending a session permanently disables its handlers. */
export class PdfWidthBatchModal extends Modal {
  private occurrences: PdfWidthOccurrence[];
  private plan: PdfWidthBatchPlan | null = null;
  private ended = false;
  private page = 0;
  private previewToken = '';
  private previewMode = '';
  private input: HTMLInputElement | null = null;
  private mode: HTMLSelectElement | null = null;
  private error: HTMLElement | null = null;
  private summary: HTMLElement | null = null;
  private rows: HTMLElement | null = null;
  private navigation: HTMLElement | null = null;
  private applyButton: HTMLButtonElement | null = null;

  constructor(
    app: App, source: string,
    private onApply: ((plan: PdfWidthBatchPlan) => void) | null,
    private onEnd: (() => void) | null = null,
  ) {
    super(app);
    this.occurrences = collectPdfWidthOccurrences(source);
  }

  onOpen(): void {
    if (this.ended) { this.close(); return; }
    this.setTitle('Normalize PDF widths in current note');
    this.contentEl.classList.add('pdf-resize-batch');
    const form = this.contentEl.createEl('form');
    form.classList.add('pdf-resize-width-form');
    const label = form.createEl('label', { text: 'Width: 100–4096 pixels or 1–100%' });
    this.input = label.createEl('input', { type: 'text', attr: { placeholder: 'Example: 500 or 75%' } });
    this.input.value = '500';
    this.input.addEventListener('input', () => this.refresh());
    const presets = form.createDiv();
    presets.classList.add('pdf-resize-width-actions');
    for (const width of [320, 500, 720]) {
      const preset = presets.createEl('button', { type: 'button', text: `${width} px` });
      preset.addEventListener('click', () => {
        if (this.ended || !this.input) return;
        this.input.value = String(width);
        this.refresh();
      });
    }
    const modeLabel = form.createEl('label', { text: 'Process' });
    this.mode = modeLabel.createEl('select');
    this.mode.createEl('option', { text: 'All eligible PDF embeds', attr: { value: 'all' } });
    this.mode.createEl('option', { text: 'Only PDF embeds without a size', attr: { value: 'missing' } });
    this.mode.addEventListener('change', () => this.refresh());
    this.error = form.createEl('p', { attr: { role: 'alert', 'aria-live': 'polite' } });
    this.summary = form.createEl('p', { attr: { role: 'status', 'aria-live': 'polite' } });
    this.rows = form.createDiv();
    this.rows.classList.add('pdf-resize-batch-rows');
    this.navigation = form.createDiv();
    this.navigation.classList.add('pdf-resize-width-actions');
    const actions = form.createDiv();
    actions.classList.add('pdf-resize-width-actions');
    this.applyButton = actions.createEl('button', { text: 'Apply changes', type: 'submit' });
    const cancel = actions.createEl('button', { text: 'Cancel', type: 'button' });
    cancel.addEventListener('click', () => this.close());
    form.addEventListener('submit', event => {
      event.preventDefault();
      if (this.ended || !this.input || !this.mode) return;
      // Do not commit controls that have not yet been reflected in the preview.
      if (this.input.value !== this.previewToken || this.mode.value !== this.previewMode) {
        this.refresh();
        return;
      }
      if (!this.plan?.edits.length) return;
      const plan = this.plan;
      const callback = this.onApply;
      this.close(); // Consume the session and release callbacks before writing.
      callback?.(plan);
    });
    this.refresh();
    this.input.focus();
  }

  private refresh(): void {
    if (this.ended || !this.input || !this.mode || !this.error || !this.summary || !this.applyButton) return;
    this.previewToken = this.input.value;
    this.previewMode = this.mode.value;
    this.plan = planPdfWidthBatch(this.occurrences, this.previewToken, this.previewMode as PdfWidthBatchMode);
    this.page = 0;
    this.applyButton.disabled = !this.plan?.edits.length;
    this.input.setAttribute('aria-invalid', String(!this.plan));
    this.error.setText(this.plan ? '' : 'Enter a whole number from 100 through 4096 for pixels, or 1% through 100%, without spaces.');
    if (!this.plan) {
      this.summary.setText('No changes can be applied until the input is valid.');
    } else {
      const { edits, rows, width, mode } = this.plan;
      const scope = mode === 'all' ? 'All eligible PDF embeds' : 'Only PDF embeds without a size';
      const counts = { unchanged: 0, excluded: 0, protected: 0 };
      for (const row of rows) if (row.status !== 'change') counts[row.status]++;
      this.summary.setText(`${formatPdfSize(width)}${width.unit === 'px' ? ' px' : ''} — ${scope}. `
        + `${edits.length} changes; ${counts.unchanged} unchanged; ${counts.excluded + counts.protected} skipped. `
        + (rows.length === 0 ? 'No eligible PDF embeds found.' : edits.length === 0 ? 'Nothing to change.' : 'Review before applying.'));
    }
    this.renderPage();
  }

  private renderPage(): void {
    if (this.ended || !this.rows || !this.navigation) return;
    this.rows.empty();
    this.navigation.empty();
    if (!this.plan) return;
    for (const row of this.plan.rows.slice(this.page * PAGE_SIZE, (this.page + 1) * PAGE_SIZE)) {
      const item = this.rows.createDiv();
      item.classList.add('pdf-resize-batch-row');
      item.createEl('p', { text: `Line ${row.line}, occurrence ${row.ordinal}: ${row.path}` });
      const old = row.target.alias === null ? 'No size' : row.target.alias === '' ? 'Empty alias' : row.target.alias;
      const next = row.status === 'change' ? formatPdfSize(this.plan.width) : old;
      item.createEl('p', { text: `${old} → ${next} — ${STATUS_TEXT[row.status]}` });
    }
    const pages = Math.ceil(this.plan.rows.length / PAGE_SIZE);
    if (pages <= 1) return;
    const previous = this.navigation.createEl('button', { text: 'Previous', type: 'button' });
    previous.disabled = this.page === 0;
    this.navigation.createEl('small', { text: `Page ${this.page + 1} of ${pages}` });
    const next = this.navigation.createEl('button', { text: 'Next', type: 'button' });
    next.disabled = this.page >= pages - 1;
    const currentPage = this.page;
    const plan = this.plan;
    const navigate = (page: number) => {
      if (this.ended || this.plan !== plan || this.page !== currentPage || page < 0 || page >= pages) return;
      this.page = page;
      this.renderPage();
    };
    previous.addEventListener('click', () => navigate(currentPage - 1));
    next.addEventListener('click', () => navigate(currentPage + 1));
  }

  onClose(): void {
    if (this.ended) return;
    this.ended = true;
    this.onApply = null;
    this.plan = null;
    this.occurrences = [];
    this.input = this.mode = null;
    this.error = this.summary = this.rows = this.navigation = null;
    this.applyButton = null;
    this.contentEl.empty();
    const onEnd = this.onEnd;
    this.onEnd = null;
    onEnd?.();
  }
}
