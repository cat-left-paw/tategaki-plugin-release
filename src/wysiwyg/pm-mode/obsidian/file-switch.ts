// New for 1.5.0 A1a (D-A1-7). Not in Nyoze. The order of the notes the file switcher lists: the notes opened lately first (Obsidian's own list of last opened files, as the current writing mode starts its list), then the others in the
// vault's order. A path that is not a note of the vault is left out; a note is listed once.
import type { TFile } from "obsidian";

export function orderFileSwitchItems<T extends Pick<TFile, "path">>(files: readonly T[], recentPaths: readonly string[]): T[] {
	const byPath = new Map<string, T>();
	for (const file of files) byPath.set(file.path, file);
	const ordered: T[] = [], used = new Set<string>();
	for (const path of recentPaths) {
		const file = byPath.get(path);
		if (!file || used.has(path)) continue;
		ordered.push(file); used.add(path);
	}
	for (const file of files) if (!used.has(file.path)) { ordered.push(file); used.add(file.path); }
	return ordered;
}
