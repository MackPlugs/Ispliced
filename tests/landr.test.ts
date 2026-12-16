import { describe, expect, it } from "vitest";

import { landrQuery } from "../src/catalogue/landr/query";
import { LandrPack, LandrSample, mapLandrPackPage, mapLandrPage } from "../src/catalogue/landr/map";
import type { CatalogueFilters, CatalogueSample } from "../src/catalogue/types";

const filters: CatalogueFilters = {
  view: "samples",
  sortBy: "relevance",
  bpm: undefined,
  bpmType: "exact",
  sampleType: "any",
  instruments: new Set(),
  genres: new Set(),
  excludedInstruments: new Set(),
  excludedGenres: new Set(),
  tags: [],
  excludedTags: [],
  musicKey: null,
  chordType: null,
  packFilter: null,
  filtersActive: false,
};

function sample(overrides: Partial<LandrSample> = {}): LandrSample {
  return {
    guid: "g1",
    name: "PC_Kick_01",
    bpm: 128,
    duration: 13.7143,
    sampleState: "Available",
    sampleType: "loop",
    waveformUrl: "https://assets.landr.com/waveform.json",
    key: { root: "DSharpEFlat", quality: "minor" },
    pack: {
      guid: "p1",
      name: "RAW HYPNOTIC TECHNO",
      slug: "raw-hypnotic-techno",
      artworkUrl: "https://assets.landr.com/artwork",
      artist: null,
      label: { name: "PRISM WAVES AUDIO" },
    },
    classifiers: [
      { code: "kick", type: "Instrument", isPackClassifier: false },
      { code: "techno", type: "Genre", isPackClassifier: true },
      { code: "hi_hat", type: "Tag", isPackClassifier: false },
      { code: "kick", type: "Instrument", isPackClassifier: true },
    ],
    ...overrides,
  };
}

function query(overrides: Partial<CatalogueFilters> = {}) {
  return new URLSearchParams(landrQuery({ ...filters, ...overrides }, "dark kick", "42"));
}

describe("LANDR query", () => {
  it("passes the text, facets and sort through", () => {
    const params = query({
      sortBy: "popularity",
      instruments: new Set(["instrument:kick"]),
      genres: new Set(["genre:techno"]),
      tags: [{ uuid: "tag:909", label: "909" }],
    });

    expect(params.get("textsearch")).toBe("dark kick");
    expect(params.getAll("instruments")).toEqual(["kick"]);
    expect(params.getAll("genres")).toEqual(["techno"]);
    expect(params.getAll("tags")).toEqual(["909"]);
    expect(params.get("orderby")).toBe("trending");
  });

  it("routes a clicked result chip to its own facet family", () => {
    const params = query({ tags: [{ uuid: "genre:techno", label: "Techno" }] });

    expect(params.getAll("genres")).toEqual(["techno"]);
    expect(params.getAll("tags")).toEqual([]);
  });

  it("switches between exact and range tempo", () => {
    expect(query({ bpm: { bpm: "128" } }).get("bpmlowerbound")).toBe("128");
    expect(query({ bpm: { bpm: "128" } }).get("bpmupperbound")).toBe("128");

    const range = query({ bpmType: "range", bpm: { minBpm: 126, maxBpm: 130 } });
    expect(range.get("bpmlowerbound")).toBe("126");
    expect(range.get("bpmupperbound")).toBe("130");
  });

  it("maps the sample type, key and chord", () => {
    const params = query({ sampleType: "oneshot", musicKey: "D#", chordType: "minor" });

    expect(params.get("type")).toBe("one_shot");
    expect(params.get("keyrootnote")).toBe("DSharpEFlat");
    expect(params.get("keyquality")).toBe("minor");
  });

  it("sends a random seed only for random sorting", () => {
    expect(query({ sortBy: "random" }).get("randomseed")).toBe("42");
    expect(query({ sortBy: "relevance" }).get("randomseed")).toBeNull();
  });
});

describe("LANDR catalogue mapping", () => {
  it("maps a sample onto the shared shape", () => {
    const page = mapLandrPage({ data: [sample()], meta: { totalRecords: 120 } }, 2, 50);
    const item = page.items[0] as CatalogueSample;

    expect(item.uuid).toBe("g1");
    expect(item.source).toBe("landr");
    expect(item.duration).toBe(13714);
    expect(item.key).toBe("D#");
    expect(item.chord_type).toBe("minor");
    expect(item.instrument).toBe("Kick");
    expect(item.asset_category_slug).toBe("loop");
    expect(item.tags.map(tag => tag.label)).toEqual(["Kick", "Techno", "Hi-Hat"]);
    expect(item.tags.map(tag => tag.uuid)).toEqual(["instrument:kick", "genre:techno", "tag:hi_hat"]);
    expect(item.parents.items[0].name).toBe("RAW HYPNOTIC TECHNO");
    expect(item.parents.items[0].provider).toEqual({ name: "PRISM WAVES AUDIO" });
    expect(item.files[0]).toMatchObject({ asset_file_type_slug: "waveform" });
  });

  it("counts facets by taxonomy for the filter dropdowns", () => {
    const page = mapLandrPage({ data: [sample()], meta: { totalRecords: 1 } }, 1, 50);
    const byName = Object.fromEntries(page.tag_summary.map(entry => [entry.tag.label, entry.tag.taxonomy.name]));

    expect(byName["Kick"]).toBe("Instrument");
    expect(byName["Techno"]).toBe("Genre");
    expect(byName["Hi-Hat"]).toBe("Functional Attribute");
    expect(page.tag_summary.find(entry => entry.tag.label === "Kick")?.count).toBe(1);
  });

  it("reports the catalogue size on the current page", () => {
    const page = mapLandrPage({ data: [], meta: { totalRecords: 120 } }, 2, 50);

    expect(page.response_metadata.records).toBe(120);
    expect(page.pagination_metadata).toEqual({ currentPage: 2, totalPages: 3 });
  });

  it("drops samples the catalogue no longer offers", () => {
    const page = mapLandrPage({
      data: [sample({ sampleState: "Unavailable" }), sample({ guid: "g2" })],
      meta: { totalRecords: 2 },
    }, 1, 50);

    expect(page.items.map(item => item.uuid)).toEqual(["g2"]);
  });

  it("treats an unknown sample type as a one-shot", () => {
    const page = mapLandrPage({ data: [sample({ sampleType: "fx" })], meta: { totalRecords: 1 } }, 1, 50);
    expect((page.items[0] as CatalogueSample).asset_category_slug).toBe("oneshot");
  });

  it("title-cases hyphenated tag codes", () => {
    const page = mapLandrPage({
      data: [sample({ classifiers: [{ code: "j-dilla", type: "Tag", isPackClassifier: false }] })],
      meta: { totalRecords: 1 },
    }, 1, 50);

    expect((page.items[0] as CatalogueSample).tags[0].label).toBe("J Dilla");
  });
});

describe("LANDR pack catalogue mapping", () => {
  function pack(overrides: Partial<LandrPack> = {}): LandrPack {
    return {
      __typename: "Pack",
      guid: "p1",
      name: "Soulcraft",
      slug: "soulcraft",
      artworkUrl: "https://assets.landr.com/artwork",
      artist: null,
      label: { name: "Wavetick" },
      genres: [{ code: "rnb" }, { code: "soul" }],
      ...overrides,
    };
  }

  it("maps packs onto the shared pack shape", () => {
    const page = mapLandrPackPage({ data: [pack()], meta: { totalRecords: 80 } }, 2, 48);
    const item = page.items[0] as unknown as {
      source: string; uuid: string; name: string; permalink_base_url: string;
      main_genre: string; provider: { name: string }; files: { url: string }[];
    };

    expect(item.source).toBe("landr");
    expect(item.uuid).toBe("p1");
    expect(item.name).toBe("Soulcraft");
    expect(item.permalink_base_url).toBe("https://samples.landr.com/packs/soulcraft");
    expect(item.main_genre).toBe("RnB");
    expect(item.provider).toEqual({ name: "Wavetick" });
    expect(item.files[0].url).toBe("https://assets.landr.com/artwork");
    expect(page.pagination_metadata).toEqual({ currentPage: 2, totalPages: 2 });
    expect(page.tag_summary).toEqual([]);
  });

  it("skips repacks, which are not browsable packs", () => {
    const page = mapLandrPackPage({
      data: [pack(), pack({ __typename: "Repack", guid: "r1" }), pack({ guid: "p2" })],
      meta: { totalRecords: 3 },
    }, 1, 48);

    expect(page.items.map(item => item.uuid)).toEqual(["p1", "p2"]);
  });

  it("falls back to the artist when a pack has no label", () => {
    const page = mapLandrPackPage({
      data: [pack({ label: null, artist: { name: "Soul Artist" }, genres: null })],
      meta: { totalRecords: 1 },
    }, 1, 48);
    const item = page.items[0] as unknown as { provider: { name: string }; main_genre: string | null };

    expect(item.provider).toEqual({ name: "Soul Artist" });
    expect(item.main_genre).toBeNull();
  });
});
