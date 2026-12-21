export function createBus() {
  const m = new Map();
  return {
    on(e, f) { (m.get(e) ?? m.set(e, new Set()).get(e)).add(f); return () => m.get(e).delete(f); },
    emit(e, d) {
      // Review F, 7: one listener that throws (e.g. blocked storage) must not stop the others or the frame
      m.get(e)?.forEach((f) => {
        try {
          f(d);
        } catch (err) {
          console.error(`[bus] listener for "${e}" failed:`, err);
        }
      });
    },
  };
}
