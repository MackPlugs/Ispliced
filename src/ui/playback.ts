/**
 * The right of one sample to be the one that is played. A claim is made before
 * the preview starts downloading, so a slower request cannot take over from a
 * newer one when it finally finishes.
 */
export interface PlaybackClaim {
  /** Becomes `false` once another claim supersedes this one or it is stopped. */
  readonly active: boolean;
  /** Gives up the claim, invoking its stop callback if it was still active. */
  stop(): void;
  /** Gives up the claim without invoking the stop callback. */
  release(): void;
}

/** Makes sure that only one sample is played (or about to be played) at a time. */
export class PlaybackController {
  private current: PlaybackClaim | null = null;

  /**
   * Stops whatever is playing and claims playback for the caller.
   * `onStop` runs at most once, when a newer claim or `stop` interrupts it.
   */
  claim(onStop: () => void): PlaybackClaim {
    this.stop();

    const isActive = () => this.current === claim;
    const release = () => {
      if (isActive()) this.current = null;
    };
    const claim: PlaybackClaim = {
      get active() {
        return isActive();
      },
      stop: () => {
        if (!isActive()) return;
        release();
        onStop();
      },
      release,
    };

    this.current = claim;
    return claim;
  }

  /** Stops the current claim, if any - even if its sample hasn't started yet. */
  stop() {
    this.current?.stop();
  }
}
