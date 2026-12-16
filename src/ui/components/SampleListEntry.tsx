import { Chip, ProgressCircle, ProgressCircleFillCircle, ProgressCircleTrack, ProgressCircleTrackCircle, Tooltip, TooltipContent, TooltipTrigger, toast } from "@heroui/react";
import { Clock, Download, Metronome, Music2, Pause, Play } from "lucide-react";

import { memo, useEffect, useRef, useState } from "react";
import { startDrag } from "@crabnebula/tauri-plugin-drag";

import { checkDirExists, checkFileExists, IN_TAURI, IS_WINDOWS, WINDOWS_MAX_PATH, writeSampleFile } from "../../native";
import { join } from "@tauri-apps/api/path";

import { cfg } from "../../config";
import { DRAG_PREVIEW_ICON } from "../../dragIcon";
import { errorMessage } from "../../errors";
import { PlaybackClaim } from "../playback";
import { useIsCurrentPlayer, useIsCurrentPlaying, usePlayerActions } from "../player";
import { packOf, trackOf } from "../sampleTrack";
import { SpliceTag } from "../../splice/entities";
import { SpliceSample, SpliceSamplePack } from "../../splice/api";
import { decodeToWav } from "../../splice/export";
import { loadSampleAudio } from "../../splice/sampleAudio";
import { savePackSample } from "../../splice/saveSample";
import { sampleFileName, samplePath } from "../../splice/samplePath";
import { sampleWavMetadata } from "../../splice/wavMetadata";
import Waveform from "./Waveform";

const getChordTypeDisplay = (type: string | null) =>
  type == null ? "" : type == "major" ? " Major" : " Minor";

export type TagClickHandler = (tag: SpliceTag) => void;
export type PackClickHandler = (pack: SpliceSamplePack) => void;

/** How far the mouse has to move for a press to count as an attempt to drag, in pixels. */
const DRAG_THRESHOLD = 4;

type MouseTracker = ReturnType<typeof trackMouse>;

/** Tracks what has happened to the mouse button since it was pressed at the given position. */
function trackMouse(startX: number, startY: number) {
  const startedAt = performance.now();
  let releasedAt: number | null = null;
  let moved = false;

  const handleUp = () => {
    releasedAt ??= performance.now();
  };

  const handleMove = (ev: MouseEvent) => {
    if (releasedAt == null && Math.hypot(ev.clientX - startX, ev.clientY - startY) >= DRAG_THRESHOLD) {
      moved = true;
    }
  };

  window.addEventListener("mouseup", handleUp, { capture: true });
  window.addEventListener("mousemove", handleMove, { capture: true });

  return {
    stop: () => {
      window.removeEventListener("mouseup", handleUp, { capture: true });
      window.removeEventListener("mousemove", handleMove, { capture: true });
    },

    /** How long the button was held for, in milliseconds, or `null` if it's still held down. */
    heldFor: () => (releasedAt == null ? null : Math.round(releasedAt - startedAt)),

    /** Whether the mouse was moved while the button was held down. */
    moved: () => moved,
  };
}

/**
 * The shortest candidate path that fits the Windows shell, preferring the full one.
 * Returns `null` when even the bare file name is too long.
 */
async function resolveDragPath(pack: SpliceSamplePack | undefined, sample: SpliceSample, sampleDir: string) {
  const candidates = pack == null
    ? [sampleFileName(sample)]
    : [samplePath(pack, sample), samplePath(pack, sample, "pack"), sampleFileName(sample)];

  for (const candidate of candidates) {
    const fullPath = await join(sampleDir, candidate);
    if (!IS_WINDOWS || fullPath.length <= WINDOWS_MAX_PATH) return { relativePath: candidate, fullPath };
  }

  return null;
}

/**
 * Provides a view describing a catalogue sample.
 */
function SampleListEntryView(
  { sample, selected, onToggleSelected, onTagClick, onPackClick }: {
    sample: SpliceSample,
    selected: boolean,
    onToggleSelected: (uuid: string) => void,
    onTagClick: TagClickHandler,

    /** Absent when the pack has no open action or cannot open a pack's samples. */
    onPackClick?: PackClickHandler
  }
) {
  const player = usePlayerActions();
  const isCurrent = useIsCurrentPlayer(sample.uuid);
  const playing = useIsCurrentPlaying(sample.uuid);
  const [playPending, setPlayPending] = useState(false);
  const [dragPending, setDragPending] = useState(false);
  const [saving, setSaving] = useState(false);
  const fgLoading = playPending || dragPending;

  const pack = packOf(sample);
  const packCover = pack?.files.find(x => x.asset_file_type_slug == "cover_image")?.url || "img/missing-cover.png";

  const waveformUrl = sample.files.find(x => x.asset_file_type_slug == "waveform")?.url;

  const decodedSample = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const playClaim = useRef<PlaybackClaim | null>(null);
  const playAttempt = useRef(0);
  const dragAttempt = useRef(0);
  const pendingExport = useRef<Promise<void> | null>(null);

  // The shared audio element shouldn't keep playing a sample whose row is gone.
  useEffect(() => () => { playClaim.current?.stop(); }, []);

  // Warming the cache on hover makes the first play start immediately.
  function prefetch() {
    if (!IN_TAURI) return; // Browser fixtures contain no playable preview audio.
    void loadSampleAudio(sample).catch(() => {});
  }

  async function startPreview(startAt = 0) {
    playClaim.current?.stop();
    const attempt = ++playAttempt.current;
    const claim = playClaim.current = player.claim(() => player.pause());
    setPlayPending(true);

    try {
      const bytes = await ensureAudioDecoded();
      if (!claim.active) return false;

      await player.play(trackOf(sample, pack), new Blob([bytes], { type: "audio/mpeg" }), startAt);
      return true;
    } catch (error) {
      console.error("failed to load sample preview:", error);
      if (claim.active) {
        claim.release();
        playClaim.current = null;
        toast.danger("Couldn't play this sample", { description: "Please try again." });
      }
      return false;
    } finally {
      if (attempt === playAttempt.current) setPlayPending(false);
    }
  }

  function handlePlayClick() {
    if (!IN_TAURI) return;
    if (isCurrent) {
      player.toggle();
      return;
    }
    if (playPending) {
      cancelPendingPlayback();
      return;
    }
    void startPreview();
  }

  function cancelPendingPlayback() {
    playClaim.current?.stop();
    playClaim.current = null;
    playAttempt.current++;
    setPlayPending(false);
  }

  async function handleSeek(target: number) {
    if (!IN_TAURI) return;
    if (isCurrent) player.seek(target);
    else await startPreview(target);
  }

  async function handleDownload() {
    if (!IN_TAURI || saving) return;

    const { sampleDir, trimDelay } = cfg();
    if (!await checkDirExists(sampleDir)) {
      toast.danger("Sample folder not found", {
        description: "Choose an existing sample folder in the settings before downloading."
      });
      return;
    }

    setSaving(true);
    try {
      await savePackSample(sample, samplePath(pack, sample), sampleDir, trimDelay);
      toast(`Saved ${sample.name.split("/").pop()}`);
    } catch (error) {
      toast.danger("Could not save this sample", { description: errorMessage(error) });
    } finally {
      setSaving(false);
    }
  }

  async function ensureAudioDecoded() {
    if (decodedSample.current != null)
      return decodedSample.current;

    decodedSample.current = await loadSampleAudio(sample);
    return decodedSample.current;
  }

  /** Keeps the list from scrolling towards the mouse while a press is held, e.g. while dragging. */
  function preventAutoscroll(ev: React.MouseEvent) {
    // Controls can't be dragged, and have to be able to receive focus.
    if (ev.button !== 0 || (ev.target as Element).closest("button, [tabindex]") != null)
      return;

    ev.preventDefault();

    // The above also keeps whatever is focused (e.g. the search field) focused.
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }

  /** Hands the drag of the given file over to the OS, unless the mouse was already released. */
  function beginDrag(path: string, mouse: MouseTracker) {
    if (mouse.heldFor() != null) return false;

    startDrag({ item: [path], icon: DRAG_PREVIEW_ICON });
    return true;
  }

  async function exportSample(
    sampleDir: string,
    relativePath: string,
    bytes: Uint8Array<ArrayBuffer>,
    trimDelay: boolean,
  ) {
    const { wav: wavBuffer } = await decodeToWav(bytes, sample.duration, {
      trimMode: trimDelay ? "safe" : "off",
      loop: sample.asset_category_slug === "loop",
      metadata: sampleWavMetadata(sample, pack),
      bitDepth: cfg().exportBitDepth,
    });
    await writeSampleFile(sampleDir, relativePath, wavBuffer, { atomic: true });
  }

  /** Makes sure the sample exists as a WAV in the sample folder, then drags it. */
  async function prepareAndDrag(mouse: MouseTracker) {
    const { sampleDir, trimDelay } = cfg();

    if (!await checkDirExists(sampleDir)) {
      toast.danger("Sample folder not found", {
        description: "Choose an existing sample folder in the settings to drag samples into your DAW."
      });
      return null;
    }

    // Windows' shell can't drag files past MAX_PATH - the drag plugin crashes
    // the whole app if we try, so fall back to shorter layouts.
    const target = await resolveDragPath(pack, sample, sampleDir);
    if (target == null) {
      toast.danger("Can't drag this sample", {
        description: "The path to your sample folder is too long for Windows. Choose a shorter one in the settings."
      });
      return null;
    }

    if (pendingExport.current == null && await checkFileExists(sampleDir, target.relativePath)) {
      return beginDrag(target.fullPath, mouse);
    }

    const bytes = await ensureAudioDecoded();
    pendingExport.current ??= exportSample(sampleDir, target.relativePath, bytes, trimDelay)
      .finally(() => { pendingExport.current = null; });

    await pendingExport.current;
    return beginDrag(target.fullPath, mouse);
  }

  async function handleDrag(ev: React.MouseEvent<HTMLDivElement, MouseEvent>) {
    if (!IN_TAURI || ev.button !== 0) return;
    if ((ev.target as Element).closest('[data-draggable="false"]') != null) return;

    // Preparing a sample takes a while, and the OS only starts a drag while the
    // mouse button is still held down by the time it's ready.
    const mouse = trackMouse(ev.clientX, ev.clientY);
    const attempt = ++dragAttempt.current;
    setDragPending(true);

    try {
      const started = await prepareAndDrag(mouse);

      // Let the user know a prepared sample is ready, unless they merely clicked.
      if (started === false && mouse.moved() && attempt === dragAttempt.current) {
        toast("Sample ready", { description: "It has finished downloading. Drag it again to use it." });
      }
    } catch (err) {
      console.error("failed to prepare sample for dragging:", err);
      if (attempt === dragAttempt.current) {
        toast.danger("Couldn't prepare this sample", { description: errorMessage(err) });
      }
    } finally {
      if (attempt === dragAttempt.current) setDragPending(false);
      mouse.stop();
    }
  }

  const packCoverImage = (
    <img src={packCover} alt={pack?.name ?? ""} width={36} height={36} loading="lazy" decoding="async"
      className="rounded-sm object-cover" draggable={false} />
  );

  return (
    <div onMouseOver={prefetch} onMouseDown={preventAutoscroll}
      className={`group flex w-full px-3 py-2 gap-6 rounded-2xl transition-colors
                    items-center hover:bg-surface-secondary cursor-grab select-none`}
    >
      <input
        type="checkbox"
        checked={selected}
        onChange={() => onToggleSelected(sample.uuid)}
        aria-label={`Select ${sample.name}`}
        data-draggable="false"
        className="size-4 shrink-0 cursor-pointer"
      />

      { /* when loading, set the cursor for everything to a waiting icon */}
      {fgLoading && <style> {`* { cursor: wait }`} </style>}

      { /* pack cover + play/stop control */}
      <div className="flex items-center gap-3 shrink-0">
        {onPackClick == null || pack == null
          ? packCoverImage
          : <Tooltip>
              <TooltipTrigger>
                <button
                  type="button"
                  onClick={() => onPackClick(pack)}
                  aria-label={`Show samples from ${pack.name}`}
                  data-draggable="false"
                  className="cursor-pointer"
                >{packCoverImage}</button>
              </TooltipTrigger>
              <TooltipContent>
                <div className="flex flex-col gap-2 p-3 max-w-40">
                  <img src={packCover} alt={pack.name} width={128} height={128}
                    loading="lazy" decoding="async" className="rounded-lg" />
                  <span className="text-sm font-medium">{pack.name}</span>
                  <span className="text-xs text-muted text-balance">Click to show samples from this pack</span>
                </div>
              </TooltipContent>
            </Tooltip>}

        <button
          type="button"
          onClick={handlePlayClick}
          aria-label={playing ? "Pause sample" : playPending ? "Cancel playback" : "Play sample"}
          data-draggable="false"
          className={`flex items-center justify-center w-8 h-8 rounded-full shrink-0
                      cursor-pointer transition-colors hover:bg-surface-tertiary
                      ${playing ? "text-accent" : "text-current"}`}
        >
          {fgLoading
            ? <ProgressCircle aria-label="Loading sample..." className="h-6" isIndeterminate>
                <ProgressCircleTrack>
                  <ProgressCircleTrackCircle />
                  <ProgressCircleFillCircle />
                </ProgressCircleTrack>
              </ProgressCircle>
            : playing
              ? <Pause className="size-4" fill="currentColor" />
              : <Play className="size-4" fill="currentColor" />}
        </button>

        <button
          type="button"
          onClick={handleDownload}
          aria-label={`Download ${sample.name}`}
          data-draggable="false"
          disabled={saving}
          className="flex items-center justify-center w-8 h-8 rounded-full shrink-0
                     cursor-pointer transition-colors hover:bg-surface-tertiary
                     disabled:opacity-50 disabled:cursor-wait"
        >
          {saving
            ? <ProgressCircle aria-label="Saving sample..." className="h-5" isIndeterminate>
                <ProgressCircleTrack>
                  <ProgressCircleTrackCircle />
                  <ProgressCircleFillCircle />
                </ProgressCircleTrack>
              </ProgressCircle>
            : <Download className="size-4" />}
        </button>
      </div>

      { /* sample name + tags */}
      <div className="flex-1 min-w-0 space-y-1" onMouseDown={handleDrag}>
        <div className="flex items-baseline gap-2 min-w-0">
          <span className="truncate">{sample.name.split("/").pop()}</span>
          <span className="text-sm text-muted shrink-0">
            {sample.asset_category_slug == "oneshot" ? "one-shot" : "loop"}
          </span>
        </div>

        <div className="flex gap-1 overflow-hidden">{sample.tags.map(x => (
          <Chip key={x.uuid}
            size="sm" className="cursor-pointer shrink-0"
            onClick={() => onTagClick(x)}
            data-draggable="false"
          >
            {x.label}
          </Chip>
        ))}</div>
      </div>

      { /* waveform preview */}
      {waveformUrl &&
        <Waveform
          src={waveformUrl}
          active={isCurrent}
          onSeek={handleSeek}
          className="w-40 h-10 shrink-0"
        />}

      { /* other metadata */}
      <div className="grid grid-cols-3 gap-2 w-64 shrink-0 text-sm text-muted tabular-nums"
        onMouseDown={handleDrag}
      >
        <div className="flex items-center gap-1.5 whitespace-nowrap" title="Key">
          <Music2 className="size-4 shrink-0" />
          <span>
            {sample.key != null
              ? `${sample.key.toUpperCase()}${getChordTypeDisplay(sample.chord_type)}`
              : "—"}
          </span>
        </div>

        <div className="flex items-center gap-1.5 whitespace-nowrap" title="Duration">
          <Clock className="size-4 shrink-0" />
          <span>{`${(sample.duration / 1000).toFixed(2)}s`}</span>
        </div>

        <div className="flex items-center gap-1.5 whitespace-nowrap" title="Tempo">
          <Metronome className="size-4 shrink-0" />
          <span>{sample.bpm != null ? `${sample.bpm} BPM` : "—"}</span>
        </div>
      </div>
    </div>
  );
}

export default memo(SampleListEntryView);
