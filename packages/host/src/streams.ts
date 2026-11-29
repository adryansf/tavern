/**
 * Encodes Hub topics for a single UI connection.
 * "telemetry" snapshots ({type:"snapshot", ts, accounts:[...]}) are delta-encoded per subscriber:
 *   {type:"telemetry.delta", ts, full, upsert:{id: account}, remove:[id], order:[id]}
 * Other topics pass through untouched.
 */
import { DeltaEncoder, type Hub } from "@tavern/core";

export interface SnapshotLike {
  type: "snapshot";
  ts: number;
  accounts: Array<{ id: string } & Record<string, unknown>>;
  [k: string]: unknown;
}

export function subscribeEncoded(hub: Hub, topic: string, send: (msg: unknown) => void): () => void {
  if (topic !== "telemetry") return hub.subscribe(topic, send);
  const enc = new DeltaEncoder<Record<string, unknown>>();
  let first = true;
  return hub.subscribe(topic, (raw) => {
    const snap = raw as SnapshotLike;
    if (!snap || snap.type !== "snapshot" || !Array.isArray(snap.accounts)) return send(raw);
    const { type: _t, ts, accounts, ...rest } = snap;
    const delta = enc.encode(
      accounts.map((a) => [String(a.id), a]),
      Object.keys(rest).length ? rest : undefined,
      first,
    );
    first = false;
    // Always send at least the timestamp: the UI uses it as heartbeat / clock offset.
    send(delta ? { type: "telemetry.delta", ts, ...delta } : { type: "telemetry.delta", ts, full: false, upsert: {}, remove: [], order: null });
  });
}
