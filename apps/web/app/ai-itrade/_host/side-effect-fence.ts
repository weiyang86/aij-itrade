/** Ephemeral UI lifecycle only. Never authenticates a request or replaces server authorization. */
export class SideEffectFence {
  private generation = 0;
  private active = false;
  private readonly receipts = new WeakMap<object, number>();
  private cancelled() { return Object.assign(new Error("Response cancelled by session revalidation"), { name: "AbortError", code: "UI_RESPONSE_STALE" }); }
  invalidate() { this.generation++; this.active = false; }
  activate() { this.active = true; }
  begin() {
    if (!this.active) throw this.cancelled();
    return this.generation;
  }
  issue<T extends object>(value: T, generation: number): T {
    if (!this.active || generation !== this.generation) throw this.cancelled();
    this.receipts.set(value, generation); return value;
  }
  deliver<T extends object>(value: T, sink: (value: T) => void) {
    if (!this.active || this.receipts.get(value) !== this.generation) throw this.cancelled();
    this.receipts.delete(value); sink(value);
  }
}
