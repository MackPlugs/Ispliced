import type { CatalogueSample } from "../types";
import { httpFetch } from "../../http";
import { landrGraphql } from "./client";

const QUERY = "query SampleStream($sampleGuid: ID!) { sampleStream(sampleGuid: $sampleGuid) { url } }";

type SampleStream = { sampleStream: { url: string } | null };

/** Downloads the sample's public full-length MP3 stream; LANDR does not scramble it. */
export async function landrPreview(sample: CatalogueSample): Promise<Uint8Array<ArrayBuffer>> {
  const url = await streamUrl(sample.uuid);
  const response = await httpFetch(url);

  if (!response.ok) throw new Error(`preview download failed (${response.status})`);
  return new Uint8Array(await response.arrayBuffer());
}

async function streamUrl(sampleGuid: string) {
  const data = await landrGraphql<SampleStream>("SampleStream", {
    variables: { sampleGuid },
    query: QUERY,
  });

  const url = data.sampleStream?.url;
  if (url == null) throw new Error("this sample has no preview audio");
  return url;
}
