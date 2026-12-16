import { emit, listen } from "@tauri-apps/api/event";

import { mockSearch } from "../dev/mock";
import { IN_TAURI } from "../native";

const RETRY_INTERVAL_MS = 1500;
const TIMEOUT_MS = 20000;

type SearchEvents = {
  emit(event: string, payload: unknown): Promise<void>;
  listen<T>(event: string, handler: (event: { payload: T }) => void): Promise<() => void>;
};

type SearchResult = { id: string; ok: boolean; body?: string; error?: string };

/**
 * Sends searches to the hidden helper webview. Requests are sent repeatedly
 * until there's a result, as the helper might still be loading or might reload
 * while searching. It ignores requests it's already handling, so repeats never
 * cause overlapping searches.
 */
export function createSearchTransport(events: SearchEvents) {
  return (body: string): Promise<string> => {
    const id = crypto.randomUUID();

    return new Promise<string>((resolve, reject) => {
      let settled = false;
      let retry: ReturnType<typeof setInterval> | undefined;
      let unlisten: (() => void) | null = null;

      const cleanup = () => {
        clearInterval(retry);
        clearTimeout(timer);
        unlisten?.();
      };

      const fail = (error: unknown) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(error instanceof Error ? error : new Error(String(error)));
      };

      const timer = setTimeout(() => {
        fail(new Error("Splice search timed out (the helper may still be loading)."));
      }, TIMEOUT_MS);

      events.listen<SearchResult>("splice-result", ({ payload }) => {
        if (payload.id !== id || settled) return;
        if (!payload.ok || payload.body == null) {
          fail(new Error(payload.error ?? "Splice search failed"));
          return;
        }
        settled = true;
        cleanup();
        resolve(payload.body);
      }).then(off => {
        if (settled) {
          off();
          return;
        }
        unlisten = off;
        retry = setInterval(() => {
          if (!settled) events.emit("splice-search", { id, body }).catch(fail);
        }, RETRY_INTERVAL_MS);
        events.emit("splice-search", { id, body }).catch(fail);
      }).catch(fail);
    });
  };
}

const nativeSearch = createSearchTransport({ emit, listen });

/**
 * Runs a Splice GraphQL request through the hidden helper webview (see
 * `helper.rs`), which fetches from the API's own origin to avoid the CORS
 * preflight that Cloudflare can challenge.
 */
export function spliceSearch(body: string): Promise<string> {
  if (!IN_TAURI) {
    return Promise.resolve(mockSearch(body));
  }

  return nativeSearch(body);
}
