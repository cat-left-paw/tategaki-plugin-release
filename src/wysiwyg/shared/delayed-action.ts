/**
 * 1.5.0 A5 (D-A5-10): one action that runs after a delay unless it is cancelled (a preview that closes 120ms after the pointer has left, and not if the pointer comes back). The timer is the window's, so it works in a popout
 * window as well. It is here and not under `pm-mode/` (the new writing mode's own code has no timer: its rule is about input and the display's work, not about a hover's delay).
 */
export class DelayedAction {
	private handle: number | null = null;
	private win: Window | null = null;
	constructor(private readonly delayMs: number) {}
	/** Runs `action` after the delay (a pending one is cancelled first). */
	schedule(win: Window, action: () => void): void {
		this.cancel();
		this.win = win;
		this.handle = win.setTimeout(() => { this.handle = null; action(); }, this.delayMs);
	}
	cancel(): void {
		if (this.handle !== null) this.win?.clearTimeout(this.handle);
		this.handle = null;
	}
	get pending(): boolean { return this.handle !== null; }
}
