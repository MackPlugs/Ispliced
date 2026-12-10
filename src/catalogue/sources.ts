import { CatalogueSource, CatalogueSourceId } from "./types";

/** Every source the browse tabs offer, Splice first so it stays the default. */
export const SOURCES: CatalogueSource[] = [
  {
    id: "splice",
    label: "Splice",
    capabilities: { packs: true, excludeFilters: true },
  },
  {
    id: "landr",
    label: "LANDR",
    capabilities: { packs: false, excludeFilters: false },
  },
];

export function sourceInfo(id: CatalogueSourceId): CatalogueSource {
  return SOURCES.find(source => source.id === id) ?? SOURCES[0];
}

export function isCatalogueSource(value: unknown): value is CatalogueSourceId {
  return SOURCES.some(source => source.id === value);
}
