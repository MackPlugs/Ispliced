import { exists, readTextFile, writeTextFile } from "@tauri-apps/plugin-fs";
import { BaseDirectory, downloadDir } from "@tauri-apps/api/path";
import { useState } from "react";
import { IN_TAURI } from "./native";
import type { MusicKey } from "./splice/entities";

/**
 * Represents the user configuration file of Ispliced.
 */
export interface IsplicedConfig {
  sampleDir: string;

  /** Whether to trim the MP3 encoder/decoder delay off the start of exported samples. */
  trimDelay: boolean;

  /** Whether to detect the key of downloaded loops and offer to add it to their names. */
  labelDownloads: boolean;

  /** PCM bit depth written to saved WAV files. */
  exportBitDepth: 16 | 24;

  /** Preview playback volume, 0…1. */
  volume: number;

  /** Whether previews are stretched to `targetBpm`. */
  tempoLock: boolean;

  /** The BPM previews are stretched to when tempo lock is on. */
  targetBpm: number;

  /** Whether previews are transposed to `targetKey`. */
  keyLock: boolean;

  /** The key previews are transposed to when key lock is on. */
  targetKey: MusicKey;

  /** Whether very quiet previews are boosted while playing. */
  boostPreviews: boolean;

  /** Whether the window stays above other applications. */
  alwaysOnTop: boolean;

  darkMode: boolean;
  checkUpdates: boolean;

  /** The release tag (e.g. "v1.2.0") the user chose to skip, if any. */
  skippedUpdateVersion: string;

  configured: boolean;
}

let globalCfg: IsplicedConfig = defaultCfg();
let saveQueue: Promise<void> = Promise.resolve();

function defaultCfg(): IsplicedConfig {
  return {
    sampleDir: "",
    darkMode: true,
    trimDelay: true,
    labelDownloads: false,
    exportBitDepth: 24,
    volume: 0.8,
    tempoLock: false,
    targetBpm: 120,
    keyLock: false,
    targetKey: "C",
    boostPreviews: true,
    alwaysOnTop: false,
    checkUpdates: true,
    skippedUpdateVersion: "",
    configured: false
  }
}

/**
 * Returns the global configuration object. The returned object should be treated as immutable.
 */
export function cfg(): IsplicedConfig {
  return globalCfg;
}

/**
 * Changes select values of the user configuration and saves it to the config file.
 */
export async function mutateCfg(values: Partial<IsplicedConfig>) {
  globalCfg = { ...globalCfg, ...values }
  await saveConfig();
}

/**
 * Loads user configuration from the config file. Usually is called only called once on startup.
 */
export async function loadConfig() {
  // Outside of Tauri (plain-browser UI development) there is no filesystem;
  // use an in-memory config and skip the first-time setup modal.
  if (!IN_TAURI) {
    globalCfg = { ...defaultCfg(), configured: true };
    return;
  }

  globalCfg = defaultCfg();
  let loadFailed = false;

  try {
    if (!await exists("config.json", { baseDir: BaseDirectory.AppConfig })) {
      await applyDefaultSampleDir();
      return;
    }

    const raw = await readTextFile("config.json", {
      baseDir: BaseDirectory.AppConfig,
    });
    const saved = JSON.parse(raw);
    // "placeholders" belonged to a feature that has since been removed.
    delete saved.placeholders;
    globalCfg = { ...defaultCfg(), ...saved };
  } catch (err) {
    // A missing, unreadable, or malformed config must never prevent the UI
    // from mounting. Keep the defaults and let setup or the next save repair it.
    console.error("failed to load config; using defaults:", err);
    loadFailed = true;
  }

  // Do not overwrite a file that merely failed to read this launch.
  if (!loadFailed) await applyDefaultSampleDir();
}

/**
 * New installs (and old configs with no folder) save into the user's Downloads
 * folder. Once written, it behaves like any other setting and is only changed
 * by the user in Settings.
 */
async function applyDefaultSampleDir() {
  if (globalCfg.sampleDir.trim()) return;

  try {
    const folder = await downloadDir();
    if (!folder) return;

    globalCfg = { ...globalCfg, sampleDir: folder, configured: true };
    await saveConfig();
  } catch (err) {
    console.error("could not resolve the Downloads folder:", err);
  }
}

/**
 * Synchronizes the in-memory configuration object with the config file stored on disk.
 */
export async function saveConfig() {
  if (!IN_TAURI)
    return;

  // Keep writes ordered. Settings controls can update in quick succession and
  // concurrent writeTextFile calls can otherwise leave an older snapshot on
  // disk after a newer one has completed.
  const serialized = JSON.stringify(globalCfg, null, 2);
  const write = saveQueue
    .catch(() => {}) // a failed write must not prevent later retries
    .then(() => writeTextFile("config.json", serialized, {
      baseDir: BaseDirectory.AppConfig
    }));

  saveQueue = write;
  await write;
}

/** The synchronized state between a React component and one configuration key. */
interface ConfigSyncedState<K extends keyof IsplicedConfig> {
  key: K;
  state: IsplicedConfig[K];
  setState: React.Dispatch<React.SetStateAction<IsplicedConfig[K]>>;
}

/** Synchronizes a React state pair with one key of the configuration object. */
export function useCfgSyncedState<K extends keyof IsplicedConfig>(key: K): ConfigSyncedState<K> {
  const [state, setState] = useState<IsplicedConfig[K]>(globalCfg[key]);
  return { key, state, setState };
}

/** Changes one configuration value and writes the result to disk. */
export function mutateCfgSync<K extends keyof IsplicedConfig>(value: IsplicedConfig[K], state: ConfigSyncedState<K>) {
  globalCfg[state.key] = value;
  state.setState(value);
  return saveConfig();
}
