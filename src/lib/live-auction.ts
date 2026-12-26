type Listener = (version: number) => void;
// Next's route bundles must share the same hub in this single-process VPS app.
const shared = globalThis as typeof globalThis & { sportsAuctionListeners?: Set<Listener> };
const listeners = shared.sportsAuctionListeners ??= new Set<Listener>();
export function subscribeAuction(listener: Listener) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export function publishAuction(version: number) {
  for (const listener of listeners) {
    try { listener(version); } catch { listeners.delete(listener); }
  }
}
