// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { createSearchTransport } from "../src/splice/searchClient";

type Handler = (event: { payload: unknown }) => void;

function fakeEvents() {
  let handler: Handler | null = null;
  const listeners: string[] = [];
  const emit = vi.fn(async () => {});
  return {
    events: {
      emit,
      listen: vi.fn(async <T,>(event: string, next: (event: { payload: T }) => void) => {
        listeners.push(event);
        handler = next as Handler;
        return () => { handler = null; };
      }),
    },
    emit,
    listeners,
    deliver: (payload: unknown) => handler?.({ payload }),
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("Splice search transport", () => {
  it("repeats the same request until the helper replies", async () => {
    vi.useFakeTimers();
    const env = fakeEvents();
    const search = createSearchTransport(env.events);

    const pending = search("body");
    await vi.advanceTimersByTimeAsync(1600);

    const payloads = env.emit.mock.calls.map(call => call[1] as { id: string; body: string });
    expect(payloads.length).toBeGreaterThanOrEqual(2);
    expect(new Set(payloads.map(payload => payload.id)).size).toBe(1);
    expect(payloads[0].body).toBe("body");

    env.deliver({ id: payloads[0].id, ok: true, body: "result" });
    await expect(pending).resolves.toBe("result");

    const sent = env.emit.mock.calls.length;
    await vi.advanceTimersByTimeAsync(3000);
    expect(env.emit.mock.calls.length).toBe(sent);
  });

  it("ignores results for other requests", async () => {
    const env = fakeEvents();
    const search = createSearchTransport(env.events);

    const pending = search("body");
    await Promise.resolve();
    env.deliver({ id: "someone-else", ok: true, body: "wrong" });
    env.deliver({ id: (env.emit.mock.calls[0][1] as { id: string }).id, ok: true, body: "right" });

    await expect(pending).resolves.toBe("right");
  });

  it("surfaces helper errors", async () => {
    const env = fakeEvents();
    const search = createSearchTransport(env.events);

    const pending = search("body");
    await Promise.resolve();
    env.deliver({
      id: (env.emit.mock.calls[0][1] as { id: string }).id,
      ok: false,
      error: "Splice requires browser verification",
    });

    await expect(pending).rejects.toThrow("browser verification");
  });

  it("times out when the helper never replies", async () => {
    vi.useFakeTimers();
    const env = fakeEvents();
    const search = createSearchTransport(env.events);

    const pending = search("body");
    const rejection = expect(pending).rejects.toThrow("timed out");
    await vi.advanceTimersByTimeAsync(20000);
    await rejection;
  });
});
