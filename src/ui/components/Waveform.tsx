import { useEffect, useId, useMemo, useRef, useState } from "react";
import { httpFetch } from "../../http";
import { usePlayerProgress } from "../player";

/** The flat line shown in place of a waveform that hasn't loaded yet. */
const EMPTY_WAVEFORM: number[] = new Array(64).fill(0);

const WAVEFORM_WIDTH = 1000;
const WAVEFORM_HEIGHT = 200;
const SEEK_STEP = 0.05;
const WAVEFORM_CACHE_LIMIT = 32;

/** Reuse decoded waveforms when rows re-render or scroll back into view. */
const waveformCache = new Map<string, number[]>();

function waveformPath(data: number[]) {
  const midHeight = WAVEFORM_HEIGHT / 2;
  const step = WAVEFORM_WIDTH / data.length;

  const path = [`M 0 ${midHeight}`];

  // Top half of the waveform...
  for (let i = 0; i < data.length; i++) {
    path.push(`L ${(i * step).toFixed(2)} ${(midHeight - (data[i] * midHeight)).toFixed(2)}`);
  }

  // ...and the bottom half, mirrored.
  for (let i = data.length - 1; i >= 0; i--) {
    path.push(`L ${(i * step).toFixed(2)} ${(midHeight + (data[i] * midHeight)).toFixed(2)}`);
  }

  path.push("Z");
  return path.join(" ");
}

/**
 * Displays the amplitude waveform of a sample, given the URL to its catalogue
 * "waveform" asset (a JSON amplitude array, or LANDR's `{ dataPoints }`). The
 * waveform is fetched lazily, when the component first becomes visible.
 */
export default function Waveform(
  { src, active = false, onSeek, className }: {
    src: string,

    /** Whether this waveform belongs to the loaded preview and should follow progress. */
    active?: boolean,

    /** Called when the user clicks the waveform to seek. Receives the target progress, from 0 to 1. */
    onSeek: (progress: number) => void,

    className?: string
  }
) {
  const progress = usePlayerProgress(active);
  const gradientId = useId().replace(/:/g, "");
  const container = useRef<HTMLDivElement | null>(null);
  const [waveform, setWaveform] = useState<number[] | null>(null);
  const path = useMemo(() => waveformPath(waveform ?? EMPTY_WAVEFORM), [waveform]);

  useEffect(() => {
    const cached = waveformCache.get(src);
    if (cached != null) {
      setWaveform(cached);
      return;
    }

    let cancelled = false;

    const observer = new IntersectionObserver(async entries => {
      if (!entries.some(x => x.isIntersecting))
        return;

      observer.disconnect();

      let parsed: unknown;
      try {
        const resp = await httpFetch(src);
        if (!resp.ok) {
          await resp.body?.cancel();
          throw new Error(`waveform request failed (${resp.status})`);
        }

        // Splice serves these gzipped, but the plugin-http client doesn't always
        // transparently decompress them like a browser fetch would.
        parsed = resp.headers.get("content-encoding") == "gzip"
          ? await new Response((await resp.blob()).stream().pipeThrough(new DecompressionStream("gzip"))).json()
          : await resp.json();
      } catch (error) {
        console.error("failed to load waveform:", error);
        return;
      }

      const data = waveformPoints(parsed);
      if (data == null) {
        console.error("unexpected waveform payload:", parsed);
        return;
      }

      if (!cancelled) {
        rememberWaveform(src, data);
        setWaveform(data);
      }
    });

    observer.observe(container.current!);

    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [src]);

  function handleClick(ev: React.MouseEvent<HTMLDivElement>) {
    if (waveform == null)
      return;

    const rect = ev.currentTarget.getBoundingClientRect();
    onSeek(Math.min(Math.max((ev.clientX - rect.left) / rect.width, 0), 1));
  }

  function handleKeyDown(ev: React.KeyboardEvent<HTMLDivElement>) {
    if (waveform == null)
      return;

    if (ev.key == "ArrowLeft" || ev.key == "ArrowRight") {
      ev.preventDefault();
      const delta = ev.key == "ArrowLeft" ? -SEEK_STEP : SEEK_STEP;
      onSeek(Math.min(Math.max(progress + delta, 0), 1));
    }
  }

  return (
    <div ref={container}
      onClick={handleClick}
      onKeyDown={handleKeyDown}
      className={`cursor-pointer transition-opacity hover:opacity-80 ${className ?? ""}`}
      data-draggable="false"
      role="slider"
      tabIndex={0}
      aria-label="Seek within sample"
      aria-valuemin={0} aria-valuemax={1} aria-valuenow={progress}
    >
      <svg
        className={`size-full transition-transform duration-500 ${waveform == null ? "scale-y-0" : ""}`}
        viewBox={`0 0 ${WAVEFORM_WIDTH} ${WAVEFORM_HEIGHT}`}
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="0">
            <stop offset={`${progress * 100}%`} stopColor="var(--accent)" />
            <stop offset={`${progress * 100}%`} stopColor="var(--muted)" />
          </linearGradient>
        </defs>
        <path d={path} fill={`url(#${gradientId})`} />
      </svg>
    </div>
  );
}

/** Accepts both the plain array Splice serves and LANDR's `{ dataPoints }`. */
function waveformPoints(payload: unknown): number[] | null {
  const points = Array.isArray(payload) ? payload : (payload as { dataPoints?: unknown })?.dataPoints;
  if (!Array.isArray(points)) return null;

  return points.length > 0 && typeof points[0] === "number" ? points as number[] : null;
}

function rememberWaveform(src: string, data: number[]) {
  waveformCache.set(src, data);
  if (waveformCache.size <= WAVEFORM_CACHE_LIMIT) return;

  const oldest = waveformCache.keys().next().value;
  if (oldest != null) waveformCache.delete(oldest);
}
