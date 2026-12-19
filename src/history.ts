/**
 * Undo and redo by whole snapshots. A quick run of changes, such as typing in a field,
 * becomes one step: a change within `mergeMs` of the last one joins its step.
 */
export class History<T> {
  private undos: T[] = [];
  private redos: T[] = [];
  private last = -Infinity;

  constructor(private readonly mergeMs = 1000, private readonly limit = 100) {}

  /** Call with the state a change is about to replace. Calling it twice for one change is harmless. */
  record(prev: T, now = Date.now()) {
    if (now - this.last >= this.mergeMs && this.undos.at(-1) !== prev) {
      this.undos.push(prev);
      if (this.undos.length > this.limit) this.undos.shift();
    }
    this.last = now;
    this.redos = [];
  }

  /** The state to go back to, or undefined when there is none. */
  undo(current: T): T | undefined {
    return this.step(this.undos, this.redos, current);
  }

  redo(current: T): T | undefined {
    return this.step(this.redos, this.undos, current);
  }

  get canUndo() {
    return this.undos.length > 0;
  }

  get canRedo() {
    return this.redos.length > 0;
  }

  clear() {
    this.undos = [];
    this.redos = [];
    this.last = -Infinity;
  }

  private step(from: T[], to: T[], current: T) {
    const next = from.pop();
    if (next === undefined) return undefined;
    to.push(current);
    this.last = -Infinity; // the next change starts a new step
    return next;
  }
}
