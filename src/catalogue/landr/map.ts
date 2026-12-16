import type { MusicKey, SpliceTag } from "../../splice/entities";
import type { CataloguePack, CatalogueSample, SearchPage } from "../types";

type TaxonomyName = "Genre" | "Instrument" | "Functional Attribute";
type Taxonomy = { uuid: string; name: TaxonomyName };

export type LandrClassifier = { code: string; type: string; isPackClassifier: boolean };
export type LandrKey = { root: string; quality: string };
export type LandrPack = {
  guid: string;
  name: string;
  slug: string;
  artworkUrl: string;
  artist: { name: string } | null;
  label: { name: string } | null;
  genres?: { code: string }[] | null;
  __typename?: string;
};

export type LandrSample = {
  guid: string;
  name: string;
  bpm: number | null;
  duration: number;
  sampleState: string;
  sampleType: string;
  waveformUrl: string | null;
  key: LandrKey | null;
  pack: LandrPack;
  classifiers: LandrClassifier[];
};

export type LandrPage = { data: LandrSample[]; meta: { totalRecords: number } };
export type LandrPacksPage = { data: LandrPack[]; meta: { totalRecords: number } };

/** LANDR only labels some codes itself, so the rest are title-cased. */
const LABELS: Record<string, string> = {
  edm: "EDM",
  rnb: "RnB",
  dnb: "DnB",
  hiphop: "Hip Hop",
  uk: "UK",
  hi_hat: "Hi-Hat",
  lo_fi: "Lo-Fi",
  drum_and_bass: "Drum & Bass",
};

const KEY_FROM_ROOT: Record<string, MusicKey> = {
  C: "C",
  CSharpDFlat: "C#",
  D: "D",
  DSharpEFlat: "D#",
  E: "E",
  F: "F",
  FSharpGFlat: "F#",
  G: "G",
  GSharpAFlat: "G#",
  A: "A",
  ASharpBFlat: "A#",
  B: "B",
};

const TAXONOMY: Record<string, Taxonomy> = {
  Genre: { uuid: "landr-genre", name: "Genre" },
  Instrument: { uuid: "landr-instrument", name: "Instrument" },
  Tag: { uuid: "landr-tag", name: "Functional Attribute" },
};

/** LANDR searches genres, instruments and tags through different query parameters. */
const FAMILY: Record<string, string> = {
  Genre: "genre",
  Instrument: "instrument",
  Tag: "tag",
};

/**
 * Facet ids carry their family (`genre:techno`) so a click can be routed back
 * to the right query parameter; the browse UI treats them as opaque ids.
 */
function facetId(type: string, code: string) {
  return `${FAMILY[type] ?? "tag"}:${code}`;
}

/** Turns one search page into the shape the browse UI and facet counts expect. */
export function mapLandrPage(page: LandrPage, pageNumber: number, pageSize: number): SearchPage {
  const samples = page.data.filter(sample => sample.sampleState !== "Unavailable");

  return {
    items: samples.map(mapLandrSample),
    tag_summary: summarize(samples),
    response_metadata: { records: page.meta.totalRecords },
    pagination_metadata: {
      currentPage: pageNumber,
      totalPages: Math.max(1, Math.ceil(page.meta.totalRecords / pageSize)),
    },
  };
}

function mapLandrSample(sample: LandrSample): CatalogueSample {
  return {
    source: "landr",
    uuid: sample.guid,
    name: sample.name,
    tags: tagsOf(sample.classifiers),
    files: sample.waveformUrl == null ? [] : [{
      name: "waveform",
      path: "",
      asset_file_type_slug: "waveform",
      url: sample.waveformUrl,
    }],
    parents: { items: [mapLandrPack(sample.pack)] },
    bpm: sample.bpm,
    chord_type: chordOf(sample.key),
    duration: Math.round(sample.duration * 1000),
    instrument: instrumentOf(sample.classifiers),
    key: sample.key == null ? null : KEY_FROM_ROOT[sample.key.root] ?? null,
    asset_category_slug: sample.sampleType === "loop" ? "loop" : "oneshot",
  };
}

function mapLandrPack(pack: LandrPack): CataloguePack {
  const provider = pack.label?.name ?? pack.artist?.name;

  return {
    source: "landr",
    uuid: pack.guid,
    name: pack.name,
    permalink_base_url: `https://samples.landr.com/packs/${pack.slug}`,
    main_genre: pack.genres?.[0] ? labelOf(pack.genres[0].code) : null,
    provider: provider ? { name: provider } : null,
    files: [{ path: "", asset_file_type_slug: "cover_image" as const, url: pack.artworkUrl }],
  };
}

/** Maps LANDR packs for the packs view. Repacks are curated sample mixes, not browsable packs. */
export function mapLandrPackPage(page: LandrPacksPage, pageNumber: number, pageSize: number): SearchPage {
  const packs = page.data
    .filter(pack => pack.__typename !== "Repack")
    .map(mapLandrPack);

  return {
    items: packs,
    tag_summary: [],
    response_metadata: { records: page.meta.totalRecords },
    pagination_metadata: {
      currentPage: pageNumber,
      totalPages: Math.max(1, Math.ceil(page.meta.totalRecords / pageSize)),
    },
  };
}

function tagsOf(classifiers: LandrClassifier[]): SpliceTag[] {
  const tags = new Map<string, SpliceTag>();

  for (const classifier of classifiers) {
    const id = facetId(classifier.type, classifier.code);
    if (!tags.has(id)) {
      tags.set(id, { uuid: id, label: labelOf(classifier.code) });
    }
  }

  return [...tags.values()];
}

function summarize(samples: LandrSample[]) {
  const entries = new Map<string, { tag: { uuid: string; label: string; taxonomy: Taxonomy }; count: number }>();

  for (const sample of samples) {
    const seen = new Set<string>();

    for (const classifier of sample.classifiers) {
      const id = facetId(classifier.type, classifier.code);
      if (seen.has(id)) continue;
      seen.add(id);

      const taxonomy = TAXONOMY[classifier.type] ?? TAXONOMY.Tag;
      const entry = entries.get(id);
      if (entry == null) {
        entries.set(id, {
          tag: { uuid: id, label: labelOf(classifier.code), taxonomy },
          count: 1,
        });
      } else {
        entry.count++;
      }
    }
  }

  return [...entries.values()].sort((left, right) => right.count - left.count);
}

function instrumentOf(classifiers: LandrClassifier[]) {
  const own = classifiers.find(classifier => classifier.type === "Instrument" && !classifier.isPackClassifier);
  const any = classifiers.find(classifier => classifier.type === "Instrument");
  const instrument = own ?? any;
  return instrument == null ? null : labelOf(instrument.code);
}

function chordOf(key: LandrKey | null) {
  if (key?.quality === "major") return "major" as const;
  if (key?.quality === "minor") return "minor" as const;
  return null;
}

function labelOf(code: string) {
  const known = LABELS[code];
  if (known) return known;

  return code
    .split(/[_-]/)
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}
