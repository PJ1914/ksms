/**
 * Counts writes (POST, PUT, PATCH, DELETE) made by this app, so a screen coming back into view can tell
 * whether anything may have changed since it last loaded, and skip a reload when nothing did.
 */
let writes = 0;

export function markWrite(): void {
  writes += 1;
}

export function writeCount(): number {
  return writes;
}

/** Wraps an `onRequest` tracker so every finished write is counted. */
export function countingWrites(track: () => () => void) {
  return (method: string) => {
    const done = track();
    return () => {
      done();
      if (method !== 'GET') markWrite();
    };
  };
}
