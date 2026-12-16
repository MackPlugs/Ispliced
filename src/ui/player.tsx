import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import { cfg, mutateCfg } from "../config";
import type { MusicKey } from "../splice/entities";
import { DEFAULT_BPM, clampBpm, tempoRate } from "./tempo";
import { getPlayerProgress, setPlayerProgress, subscribeToProgress } from "./playerClock";
import { fractionOf, resumeFraction } from "./playbackPosition";
import { getPlayerStatus, setPlayerStatus, subscribeToPlayerStatus } from "./playerStatus";
import { PlaybackClaim, PlaybackController } from "./playback";
import { semitoneShift } from "./pitch";
import { createPitchShifter } from "./pitchShifterWorklet";
import { previewGain } from "./previewGain";

const DEFAULT_VOLUME = 0.8;
const SETTINGS_SAVE_DELAY_MS = 300;
const PEAK_CACHE_LIMIT = 32;
const PITCH_PARAM = "semitones";

export type PlayingTrack = {
  uuid: string;
  name: string;
  pack: string;
  durationMs: number;
  bpm: number | null;
  key?: MusicKey | null;
};

type PlayerActions = {
  play: (track: PlayingTrack, audio: Blob, startAt?: number) => Promise<void>;
  /** Claims playback before a preview is downloaded; only the latest claim may start playing. */
  claim: (onStop: () => void) => PlaybackClaim;
  toggle: () => void;
  pause: () => void;
  seek: (fraction: number) => void;
  setVolume: (value: number) => void;
  setTempoLock: (enabled: boolean) => void;
  setTargetBpm: (bpm: number) => void;
  setKeyLock: (enabled: boolean) => void;
  setTargetKey: (key: MusicKey) => void;
  setLoop: (enabled: boolean) => void;
  swap: () => void;
};

type PlayerContextValue = PlayerActions & {
  track: PlayingTrack | null;
  playing: boolean;
  volume: number;
  tempoLock: boolean;
  targetBpm: number;
  keyLock: boolean;
  targetKey: MusicKey;
  loop: boolean;
  alternate: PlayingTrack | null;
};

type AudioGraph = {
  context: AudioContext;
  gain: GainNode;
  pitch: AudioWorkletNode | null;
};

const PlayerContext = createContext<PlayerContextValue | null>(null);
const PlayerActionsContext = createContext<PlayerActions | null>(null);

export function usePlayer() {
  const player = useContext(PlayerContext);
  if (!player) throw new Error("usePlayer must be used inside PlayerProvider");
  return player;
}

/** Stable callbacks for rows; changing volume or track does not re-render them. */
export function usePlayerActions() {
  const actions = useContext(PlayerActionsContext);
  if (!actions) throw new Error("usePlayerActions must be used inside PlayerProvider");
  return actions;
}

/** Whether this row is the currently loaded preview. */
export function useIsCurrentPlayer(uuid: string) {
  return useSyncExternalStore(
    subscribeToPlayerStatus,
    () => getPlayerStatus().uuid === uuid,
  );
}

/** Whether this row is both current and playing. */
export function useIsCurrentPlaying(uuid: string) {
  return useSyncExternalStore(
    subscribeToPlayerStatus,
    () => {
      const status = getPlayerStatus();
      return status.uuid === uuid && status.playing;
    },
  );
}

/** The UUID of the loaded preview, so navigation can stay in sync. */
export function useCurrentTrackUuid() {
  return useSyncExternalStore(
    subscribeToPlayerStatus,
    () => getPlayerStatus().uuid,
  );
}


/**
 * Playback progress from the shared clock. Components that pass `active: false`
 * keep a constant snapshot, so the 60 fps tick does not re-render them.
 */
export function usePlayerProgress(active = true) {
  return useSyncExternalStore(
    active ? subscribeToProgress : subscribeToNothing,
    () => (active ? getPlayerProgress() : 0),
  );
}

function subscribeToNothing() {
  return () => {};
}

/** Owns the one preview audio element that the sample rows and the bottom bar share. */
export function PlayerProvider({ children }: { children: ReactNode }) {
  const [audio] = useState(() => new Audio());
  const [playback] = useState(() => new PlaybackController());
  const [track, setTrack] = useState<PlayingTrack | null>(null);
  const [playing, setPlaying] = useState(false);
  const [volume, setVolume] = useState(() => clamp(cfg().volume ?? DEFAULT_VOLUME));
  const [tempoLock, setTempoLock] = useState(() => cfg().tempoLock);
  const [targetBpm, setTargetBpmState] = useState(() => clampBpm(cfg().targetBpm ?? DEFAULT_BPM));
  const [keyLock, setKeyLockState] = useState(() => cfg().keyLock ?? false);
  const [targetKey, setTargetKeyState] = useState<MusicKey>(() => cfg().targetKey ?? "C");
  const [loop, setLoop] = useState(false);
  const [alternate, setAlternate] = useState<PlayingTrack | null>(null);

  const objectUrl = useRef<string | null>(null);
  const currentBlob = useRef<Blob | null>(null);
  const alternateTrack = useRef<{ track: PlayingTrack; blob: Blob; position: number } | null>(null);
  const savedVolume = useRef(volume);
  const savedSettings = useRef({ tempoLock, targetBpm, keyLock, targetKey });
  const actionsRef = useRef<PlayerActions | null>(null);
  const volumeRef = useRef(volume);
  volumeRef.current = volume;
  const boostRef = useRef(1);
  const graphRef = useRef<AudioGraph | null>(null);
  const graphPromise = useRef<Promise<AudioGraph | null> | null>(null);
  const peakCache = useRef(new Map<string, number>());

  useEffect(() => {
    setPlayerStatus(track?.uuid ?? null, playing);
  }, [track, playing]);

  /** Routes the audio element through a gain (and optional pitch) node, once. */
  const ensureGraph = useCallback(() => {
    if (graphRef.current != null) return Promise.resolve(graphRef.current);
    graphPromise.current ??= (async () => {
      try {
        const context = new AudioContext();
        void context.resume().catch(error => console.error("could not start preview audio processing:", error));
        const source = context.createMediaElementSource(audio);
        const gain = context.createGain();
        let pitch: AudioWorkletNode | null = null;
        try {
          pitch = await createPitchShifter(context);
        } catch (error) {
          console.error("could not start the pitch shifter:", error);
        }
        if (pitch != null) {
          source.connect(pitch);
          pitch.connect(gain);
        } else {
          source.connect(gain);
        }
        gain.connect(context.destination);
        graphRef.current = { context, gain, pitch };
        return graphRef.current;
      } catch (error) {
        console.error("could not set up preview audio gain:", error);
        return null;
      }
    })();
    return graphPromise.current;
  }, [audio]);

  const applyGain = useCallback((boost: number) => {
    const graph = graphRef.current;
    if (graph == null) {
      audio.volume = volumeRef.current;
      return;
    }
    audio.volume = 1;
    graph.gain.gain.value = volumeRef.current * boost;
  }, [audio]);

  useEffect(() => {
    applyGain(boostRef.current);
  }, [volume, applyGain]);

  useEffect(() => {
    audio.loop = loop;
  }, [audio, loop]);

  useEffect(() => {
    audio.preservesPitch = true;
  }, [audio]);

  useEffect(() => {
    audio.playbackRate = tempoRate(track?.bpm ?? null, targetBpm, tempoLock);
  }, [audio, track, targetBpm, tempoLock]);

  useEffect(() => {
    const parameter = graphRef.current?.pitch?.parameters.get(PITCH_PARAM);
    if (parameter == null) return;
    parameter.value = keyLock ? semitoneShift(track?.key ?? null, targetKey) : 0;
  }, [track, keyLock, targetKey]);

  useEffect(() => {
    if (volume === savedVolume.current) return;

    const timer = setTimeout(() => {
      savedVolume.current = volume;
      void mutateCfg({ volume }).catch(error => console.error("could not save the volume:", error));
    }, SETTINGS_SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [volume]);

  useEffect(() => {
    const saved = savedSettings.current;
    if (saved.tempoLock === tempoLock && saved.targetBpm === targetBpm
      && saved.keyLock === keyLock && saved.targetKey === targetKey) return;

    const timer = setTimeout(() => {
      savedSettings.current = { tempoLock, targetBpm, keyLock, targetKey };
      void mutateCfg({ tempoLock, targetBpm, keyLock, targetKey })
        .catch(error => console.error("could not save the player settings:", error));
    }, SETTINGS_SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [tempoLock, targetBpm, keyLock, targetKey]);

  useEffect(() => {
    const onEnded = () => {
      setPlaying(false);
      setPlayerProgress(0);
    };

    audio.addEventListener("ended", onEnded);
    return () => audio.removeEventListener("ended", onEnded);
  }, [audio]);

  useEffect(() => {
    if (!playing) return;

    let frame = requestAnimationFrame(function tick() {
      setPlayerProgress(audio.duration > 0 ? audio.currentTime / audio.duration : 0);
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [audio, playing]);

  // Mirrors the old per-row behaviour: focus loss (e.g. dragging into a DAW) stops the preview.
  useEffect(() => {
    const onBlur = () => {
      audio.pause();
      setPlaying(false);
    };

    window.addEventListener("blur", onBlur);
    return () => window.removeEventListener("blur", onBlur);
  }, [audio]);

  useEffect(() => () => {
    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    void graphRef.current?.context.close().catch(() => {});
  }, []);

  const boostFor = useCallback(async (uuid: string, blob: Blob) => {
    if (!cfg().boostPreviews) return 1;

    let peak = peakCache.current.get(uuid);
    if (peak == null) {
      const measured = await measurePeak(blob);
      if (measured == null) return 1;
      peak = measured;
      peakCache.current.set(uuid, peak);
      if (peakCache.current.size > PEAK_CACHE_LIMIT) {
        peakCache.current.delete(peakCache.current.keys().next().value!);
      }
    }
    return previewGain(peak, true);
  }, []);

  const currentFraction = useCallback(
    () => fractionOf(audio.currentTime, audio.duration, getPlayerProgress()),
    [audio],
  );

  const start = useCallback(async (next: PlayingTrack, blob: Blob, startAt = 0) => {
    const position = resumeFraction(startAt);

    const graph = await ensureGraph();
    if (graph != null && graph.context.state === "suspended") {
      await graph.context.resume().catch(error => console.error("could not resume preview audio processing:", error));
    }
    const parameter = graph?.pitch?.parameters.get(PITCH_PARAM);
    if (parameter != null) {
      parameter.value = keyLock ? semitoneShift(next.key ?? null, targetKey) : 0;
    }

    const boost = await boostFor(next.uuid, blob);
    boostRef.current = boost;
    applyGain(boost);

    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    objectUrl.current = URL.createObjectURL(blob);

    audio.src = objectUrl.current;
    audio.playbackRate = tempoRate(next.bpm, targetBpm, tempoLock);
    setTrack(next);
    setPlayerProgress(position);

    await audio.play();

    if (position > 0) {
      const seconds = audio.duration > 0 ? audio.duration : next.durationMs / 1000;
      audio.currentTime = position * seconds;
    }
    setPlaying(true);
  }, [audio, targetBpm, tempoLock, keyLock, targetKey, ensureGraph, boostFor, applyGain]);

  const play = useCallback(async (next: PlayingTrack, blob: Blob, startAt = 0) => {
    if (track && track.uuid !== next.uuid && currentBlob.current) {
      alternateTrack.current = { track, blob: currentBlob.current, position: currentFraction() };
      setAlternate(track);
    }

    currentBlob.current = blob;
    await start(next, blob, startAt);
  }, [start, track, currentFraction]);

  const swap = useCallback(() => {
    const other = alternateTrack.current;
    if (!other) return;

    const current = track && currentBlob.current
      ? { track, blob: currentBlob.current, position: currentFraction() }
      : null;
    alternateTrack.current = current;
    setAlternate(current?.track ?? null);

    currentBlob.current = other.blob;
    void start(other.track, other.blob, other.position)
      .catch(error => console.error("could not swap the preview:", error));
  }, [start, track, currentFraction]);

  const pause = useCallback(() => {
    audio.pause();
    setPlaying(false);
  }, [audio]);

  const toggle = useCallback(() => {
    if (audio.paused) {
      void audio.play().catch(error => console.error("could not resume the preview:", error));
      setPlaying(true);
    } else {
      pause();
    }
  }, [audio, pause]);

  const seek = useCallback((fraction: number) => {
    const seconds = audio.duration > 0 ? audio.duration : (track?.durationMs ?? 0) / 1000;
    audio.currentTime = fraction * seconds;
    setPlayerProgress(fraction);
  }, [audio, track]);

  const setTargetBpm = useCallback((value: number) => setTargetBpmState(clampBpm(value)), []);
  const setTargetKey = useCallback((key: MusicKey) => setTargetKeyState(key), []);

  const claim = useCallback((onStop: () => void) => {
    // A claim always starts from a click, so create audio nodes while there's a gesture.
    void ensureGraph();
    return playback.claim(onStop);
  }, [playback, ensureGraph]);

  useEffect(() => {
    actionsRef.current = {
      play, claim, toggle, pause, seek, setVolume, setTempoLock, setTargetBpm,
      setKeyLock: setKeyLockState, setTargetKey, setLoop, swap,
    };
  }, [play, claim, toggle, pause, seek, setVolume, setTempoLock, setTargetBpm, setTargetKey, swap]);

  const actions = useMemo<PlayerActions>(() => ({
    play: (next, audio, startAt) => actionsRef.current!.play(next, audio, startAt),
    claim: onStop => actionsRef.current!.claim(onStop),
    toggle: () => actionsRef.current!.toggle(),
    pause: () => actionsRef.current!.pause(),
    seek: fraction => actionsRef.current!.seek(fraction),
    setVolume: value => actionsRef.current!.setVolume(value),
    setTempoLock: enabled => actionsRef.current!.setTempoLock(enabled),
    setTargetBpm: bpm => actionsRef.current!.setTargetBpm(bpm),
    setKeyLock: enabled => actionsRef.current!.setKeyLock(enabled),
    setTargetKey: key => actionsRef.current!.setTargetKey(key),
    setLoop: enabled => actionsRef.current!.setLoop(enabled),
    swap: () => actionsRef.current!.swap(),
  }), []);

  const value = useMemo(() => ({
    track, playing, volume,
    tempoLock, targetBpm, setTempoLock, setTargetBpm,
    keyLock, targetKey, setKeyLock: setKeyLockState, setTargetKey,
    loop, setLoop, alternate, swap,
    play, claim, toggle, pause, seek, setVolume,
  }), [track, playing, volume, tempoLock, targetBpm, keyLock, targetKey, loop, alternate, play, claim, toggle, pause, seek, swap, setTargetBpm, setTargetKey]);

  return (
    <PlayerActionsContext.Provider value={actions}>
      <PlayerContext.Provider value={value}>
        {children}
      </PlayerContext.Provider>
    </PlayerActionsContext.Provider>
  );
}

/** Measures the loudest sample of decoded audio, for the quiet-preview boost. */
async function measurePeak(blob: Blob): Promise<number | null> {
  try {
    const context = new OfflineAudioContext(1, 1, 44100);
    const buffer = await context.decodeAudioData(await blob.arrayBuffer());
    let peak = 0;
    for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
      const data = buffer.getChannelData(channel);
      for (let i = 0; i < data.length; i++) {
        const value = Math.abs(data[i]);
        if (value > peak) peak = value;
      }
    }
    return peak;
  } catch (error) {
    console.error("could not measure preview loudness:", error);
    return null;
  }
}

function clamp(value: number) {
  if (!Number.isFinite(value)) return DEFAULT_VOLUME;
  return Math.min(1, Math.max(0, value));
}
