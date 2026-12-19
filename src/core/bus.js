export function createBus() {
  const m = new Map();
  return {
    on(e, f) { (m.get(e) ?? m.set(e, new Set()).get(e)).add(f); return () => m.get(e).delete(f); },
    emit(e, d) { m.get(e)?.forEach((f) => f(d)); },
  };
}
