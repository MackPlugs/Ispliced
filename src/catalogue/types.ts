import type { SpliceSample, SpliceSamplePack, SpliceSearchResponse } from "../splice/api";
import type { ChordType, MusicKey, SpliceSampleType, SpliceSortBy, SpliceTag } from "../splice/entities";
import type { BpmFilter, BpmFilterType } from "../ui/bpm";

/** The catalogues Ispliced can search. */
export type CatalogueSourceId = "splice" | "landr";

export const DEFAULT_SOURCE: CatalogueSourceId = "splice";

/** What the browse UI must know about a source before it searches. */
export type SourceCapabilities = {
  /** Whether the source lists packs and can open a pack's samples. */
  packs: boolean;

  /** Whether the source can exclude the selected facets. */
  excludeFilters: boolean;
};

/** The static half of a catalogue source; searching lives in the adapters. */
export type CatalogueSource = {
  id: CatalogueSourceId;
  label: string;
  capabilities: SourceCapabilities;
};

/** The filter half of a catalogue query, shared by every source. */
export type CatalogueFilters = {
  view: "samples" | "packs";
  sortBy: SpliceSortBy;
  bpm: BpmFilter | undefined;
  bpmType: BpmFilterType;
  sampleType: SpliceSampleType | "any";
  instruments: Set<string>;
  genres: Set<string>;
  excludedInstruments: Set<string>;
  excludedGenres: Set<string>;
  tags: SpliceTag[];
  excludedTags: SpliceTag[];
  musicKey: MusicKey | null;
  chordType: ChordType | null;
  packFilter: CataloguePack | null;
  filtersActive: boolean;
};

export type Constraint = { name: string; uuid: string };

export type SearchPage = SpliceSearchResponse<SpliceSample | SpliceSamplePack>["data"]["assetsSearch"];

/**
 * A catalogue sample shaped like Splice's, so the browse UI, the exporter and
 * the path builder accept it unchanged. `source` is absent on legacy Splice
 * results and on fixtures.
 */
export type CatalogueSample = SpliceSample & { source?: CatalogueSourceId };

/** A catalogue pack shaped like Splice's, with its source for pack downloads. */
export type CataloguePack = SpliceSamplePack & { source?: CatalogueSourceId };
