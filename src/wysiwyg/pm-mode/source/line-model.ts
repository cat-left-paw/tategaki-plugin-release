// SPDX-License-Identifier: Apache-2.0
// Origin: this repo, 1.5.0 A3d. New. The new writing mode's one way to make the line model of a note: the current writing mode's `recomputeLineBlockKinds` (the kinds of the lines, the parts, the folds) and, as this mode needs
//   them, the lines that are its own: the depth of each list line (F4: `list-tree.ts`) and the tables it reads the way Obsidian does (F5, D-A3d-33: `obsidianTables`). Every place of the new mode that makes a line model calls this, so that the display, the edits' own checks and the tests see one
//   model. The current writing mode is not touched.
// Local changes: none (new).
import { recomputeLineBlockKinds, type SoTLineModelState } from "../../sot/sot-line-model";
import { computeListDepths } from "./list-tree";

export interface LineModelOptions {
	readonly lines: string[];
	readonly collapsedHeadingLines: ReadonlySet<number>;
	readonly normalizeLinkLabel: (label: string) => string;
}

export function recomputeLineModel(options: LineModelOptions): SoTLineModelState {
	const model = recomputeLineBlockKinds({ lines: options.lines, collapsedHeadingLines: new Set(options.collapsedHeadingLines), normalizeLinkLabel: options.normalizeLinkLabel, obsidianTables: true });
	model.lineListDepth = computeListDepths(options.lines, model);
	return model;
}
