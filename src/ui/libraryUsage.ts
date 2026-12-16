import { BaseDirectory } from "@tauri-apps/api/path";
import { exists, readTextFile, writeTextFile } from "@tauri-apps/plugin-fs";

import { IN_TAURI } from "../native";

const FILE = "usage.json";

/** Last time each library file was dragged out, keyed by its absolute path. */
export type UsageLog = Record<string, number>;

let saveQueue: Promise<void> = Promise.resolve();

/** Keeps only well-formed timestamp entries from a stored usage log. */
export function normalizeUsage(value: unknown): UsageLog {
  if (typeof value !== "object" || value == null || Array.isArray(value)) return {};

  const usage: UsageLog = {};
  for (const [path, timestamp] of Object.entries(value)) {
    if (typeof timestamp === "number" && Number.isFinite(timestamp)) usage[path] = timestamp;
  }
  return usage;
}

export async function loadUsage(): Promise<UsageLog> {
  if (!IN_TAURI) return {};

  try {
    if (!await exists(FILE, { baseDir: BaseDirectory.AppConfig })) return {};
    return normalizeUsage(JSON.parse(await readTextFile(FILE, { baseDir: BaseDirectory.AppConfig })));
  } catch (error) {
    console.error("could not load usage history:", error);
    return {};
  }
}

/** Returns a copy of `usage` with `path` marked as used at `at`. */
export function recordUsage(usage: UsageLog, path: string, at = Date.now()): UsageLog {
  return { ...usage, [path]: at };
}

/** Writes the log in order, so quick successive drags cannot overwrite each other. */
export function saveUsage(usage: UsageLog) {
  if (!IN_TAURI) return Promise.resolve();

  const write = saveQueue
    .catch(() => {})
    .then(() => writeTextFile(FILE, JSON.stringify(usage, null, 2), {
      baseDir: BaseDirectory.AppConfig,
    }));
  saveQueue = write;
  return write;
}
