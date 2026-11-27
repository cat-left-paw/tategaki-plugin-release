import { Annotation, ChangeSet, EditorState, Prec, StateField, type Extension, type Text, type Transaction } from "@codemirror/state";
import { auditTransaction, type AuditedPlan, type TransactionShape } from "../input/edit-audit";
import { differsOnlyInNumbers, placesThroughNumbers } from "../input/renumber-accept";
import { placesThroughLineBreaks, tableLineBreakPlaces } from "../input/table-accept";
import type { SourcePoint } from "../source/source-map";

/** Provenance, separate from CM's history grouping (`userEvent`). */
export const pmModeInput = Annotation.define<"commit" | "delete" | "enter" | "paste" | "command" | "selection">();
export interface SelectionHints { readonly anchor: SourcePoint; readonly head: SourcePoint }
export const pmModeSelectionHint = Annotation.define<SelectionHints>();
export interface StoredSelectionHints extends SelectionHints { readonly docRef: Text }
export const pmModeSelectionField = StateField.define<StoredSelectionHints | null>({
	create: () => null,
	update: (previous, tr) => {
		const hints = tr.annotation(pmModeInput) ? tr.annotation(pmModeSelectionHint) : undefined;
		if (hints && tr.newSelection.ranges.length === 1 && hints.anchor.offset === tr.newSelection.main.anchor && hints.head.offset === tr.newSelection.main.head) {
			return { ...hints, docRef: tr.newDoc };
		}
		return tr.docChanged || tr.selection ? null : previous;
	},
});

export function readSelectionHints(state: EditorState): StoredSelectionHints | null {
	const hints = state.field(pmModeSelectionField, false);
	return hints?.docRef === state.doc ? hints : null;
}
export function transactionShape(tr: Transaction): TransactionShape {
	const changes: { from: number; to: number; insert: string }[] = [];
	tr.changes.iterChanges((from, to, _fromB, _toB, insert) => changes.push({ from, to, insert: insert.toString() }));
	return { startDoc: tr.startState.doc, changes, selection: tr.newSelection.main, selectionRanges: tr.newSelection.ranges.length };
}

/**
 * 1.5.0 A3a round 2 (R13): whether a transaction is the plan with Obsidian's own numbering added to it (the editor numbers the numbered items again after a change while the vault's `smartIndentList` is on): made from
 * the plan's document, the document it ends with the plan's document but for the digits of numbered markers, and the selection the plan's, carried through those changes (CodeMirror maps it through them: an
 * offset in a marker that was written again goes to one end of the new marker).
 */
export function isPlanWithNumbering(plan: AuditedPlan, tr: Transaction): boolean {
	if (tr.startState.doc !== plan.docRef || !tr.docChanged || tr.newSelection.ranges.length !== 1) return false;
	const expected = ChangeSet.of(plan.changes.map(change => ({ from: change.from, to: change.to, insert: change.insert })), plan.length).apply(plan.docRef as Text).toString(), actual = tr.newDoc.toString();
	// (a document that is the plan's own, which the audit still did not accept — the changes were not the plan's, as a line break CodeMirror read as one: is not Obsidian's numbering and stays refused)
	if (expected === actual || !differsOnlyInNumbers(expected, actual)) return false;
	const { anchor, head } = tr.newSelection.main, [a0, a1] = placesThroughNumbers(expected, actual, plan.selection.anchor), [h0, h1] = placesThroughNumbers(expected, actual, plan.selection.head);
	return anchor >= a0 && anchor <= a1 && head >= h0 && head <= h1;
}

/**
 * 1.5.0 A3d round 2 (D-A3d-41): whether a transaction is the plan with the line break that Obsidian's Live Preview puts in front of a table's header row added to it (the editor's own filter for tables, `input/table-accept.ts`): made from
 * the plan's document, the document it ends with is the plan's with a line break put in front of the header row of one or more of the tables the plan reaches (no other change), and the selection is the plan's carried through the line
 * breaks. Obsidian's other filters ran before the guard's, so the transaction is what they made of it.
 */
export function isPlanWithTableLineBreak(plan: AuditedPlan, tr: Transaction): boolean {
	if (!plan.tables?.length || tr.startState.doc !== plan.docRef || !tr.docChanged || tr.newSelection.ranges.length !== 1) return false;
	const expected = ChangeSet.of(plan.changes.map(change => ({ from: change.from, to: change.to, insert: change.insert })), plan.length).apply(plan.docRef as Text).toString();
	const places = tableLineBreakPlaces(expected, tr.newDoc.toString(), plan.changes, plan.length, plan.tables);
	if (!places) return false;
	const { anchor, head } = tr.newSelection.main, [a0, a1] = placesThroughLineBreaks(places, plan.selection.anchor), [h0, h1] = placesThroughLineBreaks(places, plan.selection.head);
	return anchor >= a0 && anchor <= a1 && head >= h0 && head <= h1;
}

/** Only armed during one synchronous dispatch. No rollback and no retries. */
export class PmModeEditGuard {
	private active: { plan: AuditedPlan; selectionOnly: boolean } | null = null;
	rejected = false;
	/** How many writes were accepted with Obsidian's numbering added (R13). */
	renumbered = 0;
	/** How many writes were accepted with the line break that Obsidian's table filter puts in front of a table's header row (A3d round 2, D-A3d-41). */
	tableBreaks = 0;
	private readonly filter = (tr: Transaction) => {
		if (!this.active || !tr.annotation(pmModeInput)) return tr;
		// Only our provenance is audited. Removed annotations are detected after dispatch (D26).
		const { plan, selectionOnly } = this.active;
		const bad = selectionOnly ? tr.startState.doc !== plan.docRef || tr.docChanged : auditTransaction(plan, transactionShape(tr));
		if (!bad) return tr;
		// (Obsidian's numbering, added by its filter that ran before this one: accepted where it is only the digits of numbered markers)
		if (!selectionOnly && isPlanWithNumbering(plan, tr)) { this.renumbered++; return tr; }
		// (Obsidian's filter for tables, which ran before this one: the line break in front of a table's header row)
		if (!selectionOnly && isPlanWithTableLineBreak(plan, tr)) { this.tableBreaks++; return tr; }
		this.rejected = true;
		return [];
	};
	readonly extension: Extension = [pmModeSelectionField, Prec.highest(EditorState.transactionFilter.of(this.filter))];
	/** 1.5.0 A3c: a dispatch of the view's own is going on (a second one made now would be nested: `run` refuses it). */
	get running(): boolean { return this.active !== null; }
	isInstalled(state: EditorState): boolean {
		return state.field(pmModeSelectionField, false) !== undefined && state.facet(EditorState.transactionFilter).includes(this.filter);
	}
	run(plan: AuditedPlan, selectionOnly: boolean, dispatch: () => void): void {
		if (this.active) throw new Error("Nested PM-mode dispatch");
		this.rejected = false;
		this.active = { plan, selectionOnly };
		try { dispatch(); } finally { this.active = null; }
	}
}
