import type { MusicKey, SpliceSortBy } from "../../splice/entities";
import type { CatalogueFilters } from "../types";

/** The browse sort names map onto LANDR's own order codes. */
const SORT: Record<SpliceSortBy, string> = {
  relevance: "relevance",
  popularity: "trending",
  recency: "recent",
  random: "random",
};

/**
 * LANDR spells its key roots out (`DSharpEFlat`, `FSharpGFlat`) while the UI
 * uses sharps. Natural notes stay single letters.
 */
const KEY_ROOT: Record<MusicKey, string> = {
  "C": "C",
  "C#": "CSharpDFlat",
  "D": "D",
  "D#": "DSharpEFlat",
  "E": "E",
  "F": "F",
  "F#": "FSharpGFlat",
  "G": "G",
  "G#": "GSharpAFlat",
  "A": "A",
  "A#": "ASharpBFlat",
  "B": "B",
};

/**
 * Builds the `query` string LANDR's sample search expects: an ampersand
 * separated list of filters, repeated where a filter takes many values.
 */
export function landrQuery(filters: CatalogueFilters, query: string, randomSeed: string) {
  const params = new URLSearchParams();
  const text = query.trim();

  if (text) params.set("textsearch", text);
  appendAll(params, "instruments", codes(filters.instruments));
  appendAll(params, "genres", codes(filters.genres));
  for (const tag of filters.tags) {
    const facet = splitFacet(tag.uuid);
    params.append(facet.param, facet.code);
  }

  setBpm(params, filters);
  if (filters.sampleType !== "any") {
    params.set("type", filters.sampleType === "loop" ? "loop" : "one_shot");
  }
  if (filters.musicKey) params.set("keyrootnote", KEY_ROOT[filters.musicKey]);
  if (filters.chordType) params.set("keyquality", filters.chordType);

  params.set("orderby", SORT[filters.sortBy]);
  if (filters.sortBy === "random") params.set("randomseed", randomSeed);

  return params.toString();
}

function appendAll(params: URLSearchParams, name: string, values: Iterable<string>) {
  for (const value of values) params.append(name, value);
}

/** The query parameter each facet family is searched through. */
const FAMILY_PARAM: Record<string, string> = {
  genre: "genres",
  instrument: "instruments",
  tag: "tags",
};

/**
 * Facet ids come from the adapter as `family:code`, so a chip clicked in the
 * result row lands in the same parameter the filter dropdowns use.
 */
function splitFacet(value: string) {
  const separator = value.indexOf(":");
  if (separator < 0) return { param: FAMILY_PARAM.tag, code: value };

  return {
    param: FAMILY_PARAM[value.slice(0, separator)] ?? FAMILY_PARAM.tag,
    code: value.slice(separator + 1),
  };
}

function codes(values: Iterable<string>) {
  return [...values].map(value => splitFacet(value).code);
}

function setBpm(params: URLSearchParams, filters: CatalogueFilters) {
  if (filters.bpmType === "exact" && filters.bpm?.bpm) {
    params.set("bpmlowerbound", filters.bpm.bpm);
    params.set("bpmupperbound", filters.bpm.bpm);
    return;
  }

  if (filters.bpm?.minBpm != null) params.set("bpmlowerbound", String(filters.bpm.minBpm));
  if (filters.bpm?.maxBpm != null) params.set("bpmupperbound", String(filters.bpm.maxBpm));
}
