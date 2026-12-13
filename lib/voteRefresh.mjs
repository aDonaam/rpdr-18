// A successful write invalidates whichever season page the browser ends up on.
// Let a user-initiated navigation finish before asking Next for fresh SSR props.
export function createVoteRefresh(refresh, onError) {
  let revision = 0, applied = 0, target = null, running = false, disposed = false;
  async function flush() {
    if (disposed || running || target !== null || applied === revision) return;
    const start = revision;
    running = true;
    let retry = true;
    try {
      if (await refresh()) applied = start;
      else if (target === null) retry = false;
    } catch {
      retry = false;
    } finally {
      running = false;
      if (!disposed && !retry && target === null && applied !== revision) onError();
      if (retry || start !== revision) void flush();
    }
  }
  return {
    invalidate() { revision++; void flush(); },
    start(url) { target = url; },
    end(url) { if (target === url) target = null; void flush(); },
    retry: flush,
    dispose() { disposed = true; },
  };
}
