import { describe, expect, it, vi } from "vitest";
import { PlaybackController } from "../src/ui/playback";

describe("PlaybackController", () => {
  it("stops the previous claim when a new one is made", () => {
    const controller = new PlaybackController();
    const firstStop = vi.fn();
    const secondStop = vi.fn();
    const first = controller.claim(firstStop);
    expect(first.active).toBe(true);

    const second = controller.claim(secondStop);
    expect(first.active).toBe(false);
    expect(firstStop).toHaveBeenCalledOnce();
    expect(second.active).toBe(true);
    expect(secondStop).not.toHaveBeenCalled();
  });

  it("stops the current claim even before its sample has started", () => {
    const controller = new PlaybackController();
    const stop = vi.fn();
    const claim = controller.claim(stop);

    controller.stop();
    expect(claim.active).toBe(false);
    expect(stop).toHaveBeenCalledOnce();
  });

  it("ignores a stop after the claim was released", () => {
    const controller = new PlaybackController();
    const stop = vi.fn();
    const claim = controller.claim(stop);
    claim.release();

    claim.stop();
    controller.stop();
    expect(stop).not.toHaveBeenCalled();
    expect(claim.active).toBe(false);
  });
});
