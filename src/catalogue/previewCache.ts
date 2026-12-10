/** Enough previews to move back and forth a few times without re-downloading. */
const CACHE_LIMIT = 8;

const ready = new Map<string, Uint8Array<ArrayBuffer>>();
const pending = new Map<string, Promise<Uint8Array<ArrayBuffer>>>();

/**
 * Downloads one preview once, even when the row, the player bar and a repeat
 * play all ask for it at the same time. Keys are namespaced by source.
 */
export function cachedPreview(
  key: string,
  load: () => Promise<Uint8Array<ArrayBuffer>>,
): Promise<Uint8Array<ArrayBuffer>> {
  const cached = ready.get(key);
  if (cached != null) return Promise.resolve(cached);

  const inFlight = pending.get(key);
  if (inFlight != null) return inFlight;

  const job = load()
    .then(bytes => {
      remember(key, bytes);
      return bytes;
    })
    .finally(() => pending.delete(key));

  pending.set(key, job);
  return job;
}

function remember(key: string, bytes: Uint8Array<ArrayBuffer>) {
  ready.delete(key);
  ready.set(key, bytes);

  if (ready.size <= CACHE_LIMIT) return;
  const oldest = ready.keys().next().value;
  if (oldest != null) ready.delete(oldest);
}
