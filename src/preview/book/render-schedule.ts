/**
 * When the reading view builds its book again.
 *
 * A request for a new book comes from many places: the settings changed (the reader is waiting: soon), the file was saved by another pane (the
 * writer may keep saving: late, and only once they stop), the window moved. Building again costs the reader's page, so the scheduler (1) waits a
 * short time after the last ordinary request and a long time after the last save, whichever comes first, and (2) the view skips the build when what
 * it would build is exactly what is on screen (`renderKeyFor`).
 */

/** Quiet time after an ordinary request (a setting, a file open) before the book is built again. */
export const RENDER_DELAY_MS = 80;
/** Quiet time after the last save of the shown note (`vault.on("modify")`): a writer in the next pane saves every few seconds. */
export const MODIFY_RENDER_DELAY_MS = 1000;

export interface RenderTimers {
	now(): number;
	set(callback: () => void, delayMs: number): number;
	clear(id: number): void;
}

export class RenderScheduler {
	private timer: number | null = null;
	/** the time the next ordinary / save request is due (null = none pending) */
	private shortDue: number | null = null;
	private longDue: number | null = null;

	constructor(
		private readonly timers: RenderTimers,
		private readonly run: () => void,
	) {}

	/** An ordinary request: run `RENDER_DELAY_MS` after the last one. A pending save request is not postponed by it (and does not postpone it). */
	request(): void {
		this.shortDue = this.timers.now() + RENDER_DELAY_MS;
		this.arm();
	}

	/** The note was saved: run `MODIFY_RENDER_DELAY_MS` after the last save (every save pushes it back), unless an ordinary request is due sooner. */
	requestAfterModify(): void {
		this.longDue = this.timers.now() + MODIFY_RENDER_DELAY_MS;
		this.arm();
	}

	get pending(): boolean {
		return this.timer !== null;
	}

	cancel(): void {
		if (this.timer !== null) this.timers.clear(this.timer);
		this.timer = null;
		this.shortDue = null;
		this.longDue = null;
	}

	private arm(): void {
		if (this.timer !== null) this.timers.clear(this.timer);
		const due = Math.min(this.shortDue ?? Number.POSITIVE_INFINITY, this.longDue ?? Number.POSITIVE_INFINITY);
		const delay = Math.max(0, due - this.timers.now());
		this.timer = this.timers.set(() => {
			this.timer = null;
			this.shortDue = null;
			this.longDue = null;
			this.run();
		}, delay);
	}
}

/** A short fingerprint of a long string (cyrb53). Not a security hash: it only tells two book HTMLs apart. */
export function hashString(text: string): string {
	let h1 = 0xdeadbeef;
	let h2 = 0x41c6ce57;
	for (let i = 0; i < text.length; i++) {
		const ch = text.charCodeAt(i);
		h1 = Math.imul(h1 ^ ch, 2654435761);
		h2 = Math.imul(h2 ^ ch, 1597334677);
	}
	h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
	h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
	return `${text.length}:${(4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36)}`;
}

/**
 * What a book is built from: the file, the book's HTML (body and cover) and everything the pager reads from the settings. Two builds with the
 * same key look the same, so the second is not needed. `inputs` is serialized as it is: pass only what the pager uses.
 */
export function renderKeyFor(parts: { path: string; title: string; bodyHtml: string; coverHtml: string | null; inputs: unknown }): string {
	return [parts.path, parts.title, hashString(parts.bodyHtml), hashString(parts.coverHtml ?? ""), hashString(JSON.stringify(parts.inputs) ?? "")].join("|");
}
