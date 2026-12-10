import { fetch as tauriFetch } from "@tauri-apps/plugin-http";

import { IN_TAURI } from "./native";

/**
 * The Tauri HTTP client bypasses CORS but only exists inside the app shell;
 * `yarn dev` in a plain browser falls back to the webview's own fetch.
 */
export const httpFetch = IN_TAURI ? tauriFetch : window.fetch.bind(window);
