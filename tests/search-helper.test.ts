import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { expect, it, vi } from "vitest";

type FetchResponse = {
  ok: boolean;
  status: number;
  headers: { get: (name: string) => string | null };
  text: () => Promise<string>;
};

function response(overrides: Partial<FetchResponse> = {}): FetchResponse {
  return {
    ok: true,
    status: 200,
    headers: { get: () => null },
    text: async () => '{"data":{}}',
    ...overrides,
  };
}

type Listener = (message: { payload: { id: string; body: string } }) => Promise<void>;

function loadHelper(fetchImpl: (url: string, init: unknown) => Promise<FetchResponse>) {
  const rust = readFileSync(new URL("../src-tauri/src/helper.rs", import.meta.url), "utf8");
  expect(rust).toContain('include_str!("splice-helper.js")');

  const script = readFileSync(new URL("../src-tauri/src/splice-helper.js", import.meta.url), "utf8");
  let listener!: Listener;
  const emit = vi.fn(async (_event: string, _payload: unknown) => {});
  const fetch = vi.fn(fetchImpl);
  const setTimer = vi.fn((callback: () => void, ms: number) => {
    // Fire retry delays at once, but never the request timeout that aborts the fetch.
    if (ms < 15000) callback();
    return 0;
  });

  runInNewContext(script, {
    window: { __TAURI__: { event: {
      listen: (_event: string, callback: Listener) => {
        listener = callback;
        return Promise.resolve(() => {});
      },
      emit,
    } } },
    location: { origin: "https://surfaces-graphql.splice.com", pathname: "/graphql" },
    URL,
    AbortController,
    console: { error: vi.fn() },
    fetch,
    setTimeout: setTimer,
    clearTimeout: vi.fn(),
  });

  return { listener, emit, fetch };
}

function results(emit: ReturnType<typeof vi.fn>) {
  return emit.mock.calls
    .filter(call => call[0] === "splice-result")
    .map(call => call[1]);
}

it("fetches repeated request IDs only once and replays completed replies", async () => {
  let finish!: (value: FetchResponse) => void;
  const { listener, emit, fetch } = loadHelper(() => new Promise(resolve => { finish = resolve; }));

  const message = { payload: { id: "request-1", body: "search" } };
  const pending = listener(message);
  await listener(message);
  expect(fetch).toHaveBeenCalledTimes(1);

  finish(response());
  await pending;

  await listener(message);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(results(emit)).toEqual([
    { id: "request-1", ok: true, body: '{"data":{}}' },
    { id: "request-1", ok: true, body: '{"data":{}}' },
  ]);
});

it("rejects a Cloudflare challenge page instead of passing it to the UI", async () => {
  const { listener, emit } = loadHelper(async () => response({
    headers: { get: name => (name === "cf-mitigated" ? "challenge" : null) },
  }));

  await listener({ payload: { id: "c1", body: "search" } });
  const [result] = results(emit);
  expect(result.ok).toBe(false);
  expect(result.error).toContain("browser verification");
});

it("rejects a non-JSON response body", async () => {
  const { listener, emit } = loadHelper(async () => response({ text: async () => "<html>challenge</html>" }));

  await listener({ payload: { id: "n1", body: "search" } });
  const [result] = results(emit);
  expect(result.ok).toBe(false);
  expect(result.error).toContain("non-JSON");
});

it("retries a server error and relays the eventual result", async () => {
  let calls = 0;
  const { listener, emit, fetch } = loadHelper(async () => {
    calls++;
    return calls === 1 ? response({ ok: false, status: 503 }) : response();
  });

  await listener({ payload: { id: "r1", body: "search" } });
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(results(emit)).toEqual([{ id: "r1", ok: true, body: '{"data":{}}' }]);
});
