import { App, Modal, SuggestModal } from 'obsidian';
import { MIN_PDF_WIDTH, parsePdfSize, type PdfSize } from './pdfSize';
import { parseCustomPdfWidth } from './pdfWidthEditing';

type WidthAction = { label: string; width: PdfSize | null } | { label: string; custom: true };
const ACTIONS: WidthAction[] = [
  { label: 'Compact — 320 px', width: { unit: 'px', value: 320 } },
  { label: 'Normal — 500 px', width: { unit: 'px', value: 500 } },
  { label: 'Wide — 720 px', width: { unit: 'px', value: 720 } },
  { label: 'Custom width…', custom: true },
  { label: 'Reset width', width: null },
];

/** Owns both dialogs; closing permanently invalidates callbacks and releases their state. */
export class PdfWidthPickerSession {
  private modal: Modal | null = null;
  private callback: ((width: PdfSize | null) => void) | null;
  private ended = false;

  constructor(
    private readonly app: App,
    private readonly currentAlias: string | null,
    callback: (width: PdfSize | null) => void,
    private onEnd: (() => void) | null = null,
  ) {
    this.callback = callback;
  }

  open(): void {
    if (this.ended || this.modal) return;
    this.modal = new PdfWidthPicker(this.app, this, this.currentAlias);
    this.modal.open();
  }

  openCustom(initialValue = ''): void {
    if (this.ended) return;
    const previous = this.modal;
    this.modal = null; // Closing the picker is a handoff, not cancellation.
    previous?.close();
    this.modal = new CustomPdfWidthModal(this.app, this, initialValue);
    this.modal.open();
  }

  close(): void {
    if (this.ended) return;
    this.ended = true;
    this.callback = null;
    const modal = this.modal;
    this.modal = null;
    modal?.close();
    const onEnd = this.onEnd;
    this.onEnd = null;
    onEnd?.();
  }

  dismissed(modal: Modal): void {
    if (this.modal === modal) this.close();
  }

  choose(action: WidthAction, origin: Modal): void {
    if (this.ended || this.modal !== origin) return;
    if ('custom' in action) {
      this.openCustom();
    } else {
      this.complete(action.width, origin);
    }
  }

  complete(width: PdfSize | null, origin: Modal): void {
    if (this.ended || this.modal !== origin) return;
    const callback = this.callback;
    this.close();
    callback?.(width);
  }
}

class PdfWidthPicker extends SuggestModal<WidthAction> {
  constructor(app: App, private readonly session: PdfWidthPickerSession, currentAlias: string | null) {
    super(app);
    const size = parsePdfSize(currentAlias);
    const current = currentAlias === null ? 'Default width' : size?.unit === 'percent'
      ? `Current: ${currentAlias}` : size?.unit === 'px' && size.value < MIN_PDF_WIDTH
        ? `Current: ${currentAlias} px (renders at ${MIN_PDF_WIDTH} px)`
        : `Current: ${currentAlias} px`;
    this.setPlaceholder(`${current} — choose PDF width`);
  }

  getSuggestions(query: string): WidthAction[] {
    return ACTIONS.filter(action => action.label.toLowerCase().includes(query.toLowerCase()));
  }

  renderSuggestion(action: WidthAction, el: HTMLElement): void {
    el.setText(action.label);
  }

  // Handle selection before closing: the base implementation can close before onChooseSuggestion.
  selectSuggestion(action: WidthAction, event: MouseEvent | KeyboardEvent): void {
    this.onChooseSuggestion(action, event);
  }

  onChooseSuggestion(action: WidthAction, _event: MouseEvent | KeyboardEvent): void {
    this.session.choose(action, this);
  }

  onClose(): void {
    this.session.dismissed(this);
    this.contentEl.empty();
  }
}

class CustomPdfWidthModal extends Modal {
  constructor(app: App, private readonly session: PdfWidthPickerSession, private readonly initialValue: string) {
    super(app);
  }

  onOpen(): void {
    this.setTitle('Custom PDF width');
    const form = this.contentEl.createEl('form');
    form.classList.add('pdf-resize-width-form');
    const label = form.createEl('label', { text: 'Width: 100–4096 pixels or 1–100%' });
    const input = label.createEl('input', { type: 'text', attr: { placeholder: 'Example: 500 or 75%' } });
    input.value = this.initialValue;
    const error = form.createEl('p', { attr: { role: 'alert', 'aria-live': 'polite' } });
    const actions = form.createDiv();
    actions.classList.add('pdf-resize-width-actions');
    actions.createEl('button', { text: 'Apply width', type: 'submit' });
    const cancel = actions.createEl('button', { text: 'Cancel', type: 'button' });
    cancel.addEventListener('click', () => this.close());
    form.addEventListener('submit', event => {
      event.preventDefault();
      const width = parseCustomPdfWidth(input.value);
      if (width === null) {
        error.setText('Enter a whole number from 100 through 4096 for pixels, or 1% through 100%, without spaces.');
        input.setAttribute('aria-invalid', 'true');
        return;
      }
      this.session.complete(width, this);
    });
    input.focus();
  }

  onClose(): void {
    this.session.dismissed(this);
    this.contentEl.empty();
  }
}
