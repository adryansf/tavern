/**
 * Pub/sub for core -> UI streams.
 * Topics: "telemetry" (account snapshots, delta-encoded), "chat", ...
 */
export type Listener = (msg: unknown) => void;

export class Hub {
  topics = new Map<string, Set<Listener>>();
  initials = new Map<string, () => unknown[]>();

  /**
   * Messages delivered only to a NEW subscriber right after it subscribes
   * (e.g. the chat "init" frame).
   */
  setInitial(topic: string, fn: () => unknown[]): void {
    this.initials.set(topic, fn);
  }

  subscribe(topic: string, l: Listener): () => void {
    let set = this.topics.get(topic);
    if (!set) this.topics.set(topic, (set = new Set()));
    set.add(l);
    const init = this.initials.get(topic);
    if (init) {
      for (const m of init()) {
        try {
          l(m);
        } catch {
          /* ignore */
        }
      }
    }
    return () => set!.delete(l);
  }

  publish(topic: string, msg: unknown): void {
    const set = this.topics.get(topic);
    if (!set) return;
    for (const l of set) {
      try {
        l(msg);
      } catch {
        /* a broken subscriber never affects the others */
      }
    }
  }

  subscribers(topic: string): number {
    return this.topics.get(topic)?.size ?? 0;
  }
}

/**
 * Delta encoder for keyed snapshots: emits only entries whose JSON changed since the last call.
 * Message shape: { full: boolean, upsert: Record<key, value>, remove: key[], order: key[], extra? }.
 */
export class DeltaEncoder<T> {
  last = new Map<string, string>();
  lastOrder = "";

  encode(entries: Array<[string, T]>, extra?: Record<string, unknown>, full = false) {
    const upsert: Record<string, T> = {};
    const seen = new Set<string>();
    for (const [k, v] of entries) {
      seen.add(k);
      const s = JSON.stringify(v);
      if (full || this.last.get(k) !== s) {
        upsert[k] = v;
        this.last.set(k, s);
      }
    }
    const remove = [...this.last.keys()].filter((k) => !seen.has(k));
    remove.forEach((k) => this.last.delete(k));
    const order = entries.map(([k]) => k);
    const orderKey = order.join(",");
    const changed = full || remove.length > 0 || Object.keys(upsert).length > 0 || orderKey !== this.lastOrder;
    this.lastOrder = orderKey;
    return changed ? { full, upsert, remove, order, ...(extra ? { extra } : {}) } : null;
  }

  reset(): void {
    this.last.clear();
    this.lastOrder = "";
  }
}
