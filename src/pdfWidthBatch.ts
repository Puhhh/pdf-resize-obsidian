import { formatPdfSize, type PdfSize } from './pdfSize';
import {
  parseCustomPdfWidth, planPdfWidthEdit,
  type PdfWidthEdit, type PdfWidthOccurrence,
} from './pdfWidthEditing';

export type PdfWidthBatchMode = 'all' | 'missing';
export type PdfWidthBatchStatus = 'change' | 'unchanged' | 'excluded' | 'protected';
export interface PdfWidthBatchRow extends PdfWidthOccurrence {
  readonly status: PdfWidthBatchStatus;
  readonly edit: Readonly<PdfWidthEdit> | null;
}
export interface PdfWidthBatchPlan {
  readonly width: Readonly<PdfSize>;
  readonly mode: PdfWidthBatchMode;
  readonly rows: readonly Readonly<PdfWidthBatchRow>[];
  readonly edits: readonly Readonly<PdfWidthEdit>[];
}

/** Planning never reads the live editor; all offsets belong to one captured source. */
export function planPdfWidthBatch(
  occurrences: readonly PdfWidthOccurrence[], token: string, mode: PdfWidthBatchMode,
): PdfWidthBatchPlan | null {
  const width = parseCustomPdfWidth(token);
  if (!width || (mode !== 'all' && mode !== 'missing')) return null;
  const rows = occurrences.map(occurrence => {
    const status: PdfWidthBatchStatus = occurrence.protectedAlias ? 'protected'
      : mode === 'missing' && occurrence.target.alias !== null ? 'excluded' : 'change';
    const edit = status === 'change' ? planPdfWidthEdit(occurrence.target, width) : null;
    return Object.freeze({
      ...occurrence, target: Object.freeze({ ...occurrence.target }),
      status: status === 'change' && !edit ? 'unchanged' as const : status,
      edit: edit ? Object.freeze(edit) : null,
    });
  });
  return Object.freeze({
    width: Object.freeze(width), mode, rows: Object.freeze(rows),
    edits: Object.freeze(rows.flatMap(row => row.edit ? [row.edit] : [])),
  });
}

/** Fail the entire batch on a bad range, overlap, source mismatch or inconsistent plan. */
export function validatePdfWidthBatchPlan(source: string, plan: PdfWidthBatchPlan): boolean {
  if (!parseCustomPdfWidth(formatPdfSize(plan.width)) || (plan.mode !== 'all' && plan.mode !== 'missing')) return false;
  let previousEnd = 0;
  let editIndex = 0;
  for (const row of plan.rows) {
    const { target } = row;
    if (!Number.isInteger(target.start) || !Number.isInteger(target.end)
      || target.start < previousEnd || target.end <= target.start || target.end > source.length
      || source.slice(target.start, target.end) !== target.original) return false;
    previousEnd = target.end;
    const expected = row.protectedAlias || (plan.mode === 'missing' && target.alias !== null)
      ? null : planPdfWidthEdit(target, plan.width);
    if (expected === null) {
      if (row.edit !== null || row.status === 'change') return false;
      continue;
    }
    const edit = plan.edits[editIndex++];
    if (!edit || row.status !== 'change' || row.edit !== edit
      || !Number.isInteger(edit.from) || !Number.isInteger(edit.to)
      || edit.from < target.start || edit.to < edit.from || edit.to > target.end
      || edit.from !== expected.from || edit.to !== expected.to || edit.text !== expected.text) return false;
  }
  return editIndex === plan.edits.length;
}
