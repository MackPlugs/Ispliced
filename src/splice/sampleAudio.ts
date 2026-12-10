import { fetch } from "@tauri-apps/plugin-http";

import { landrPreview } from "../catalogue/landr/preview";
import { cachedPreview } from "../catalogue/previewCache";
import { CatalogueSample } from "../catalogue/types";
import { decodeSpliceAudio } from "./decoder";

/**
 * Downloads one preview, cached by source and sample, so the row, the player
 * bar's next/previous buttons and a repeat play all share one download.
 */
export function loadSampleAudio(sample: CatalogueSample): Promise<Uint8Array<ArrayBuffer>> {
  const source = sample.source ?? "splice";

  return cachedPreview(`${source}:${sample.uuid}`, () =>
    source === "landr" ? landrPreview(sample) : splicePreview(sample));
}

/** Splice previews are scrambled; the decoder turns them back into plain MP3. */
function splicePreview(sample: CatalogueSample) {
  const file = sample.files.find(entry => entry.asset_file_type_slug == "preview_mp3");
  if (file == null) return Promise.reject(new Error("this sample has no preview audio"));

  return fetch(file.url)
    .then(response => {
      if (!response.ok) throw new Error(`preview download failed (${response.status})`);
      return response.arrayBuffer();
    })
    .then(data => decodeSpliceAudio(new Uint8Array(data)));
}
