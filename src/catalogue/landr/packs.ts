import type { CatalogueFilters, SearchPage } from "../types";
import { landrGraphql } from "./client";
import { LandrPacksPage, mapLandrPackPage } from "./map";
import { landrQuery } from "./query";

export const LANDR_PACK_PAGE_SIZE = 48;

const QUERY = `query PaginatedPacksAndRepacks($take: Int, $page: Int, $query: String, $offset: Int) {
  paginatedPacksAndRepacks(take: $take, page: $page, query: $query, offset: $offset) {
    data {
      __typename
      ... on Pack {
        guid
        name
        slug
        artworkUrl
        artist { name }
        label { name }
        genres { code }
      }
      ... on Repack {
        guid
        name
        slug
        artworkUrl
        artist { name }
        label { name }
        genres { code }
      }
    }
    meta { totalRecords }
  }
}`;

/** Searches LANDR's pack catalogue. Filters and sorting share the sample query grammar. */
export async function searchLandrPacks(
  filters: CatalogueFilters,
  query: string,
  page: number,
  randomSeed: string,
): Promise<SearchPage> {
  const data = await landrGraphql<{ paginatedPacksAndRepacks: LandrPacksPage }>("PaginatedPacksAndRepacks", {
    variables: {
      take: LANDR_PACK_PAGE_SIZE,
      page,
      offset: (page - 1) * LANDR_PACK_PAGE_SIZE,
      query: landrQuery(filters, query, randomSeed),
    },
    query: QUERY,
  });

  return mapLandrPackPage(data.paginatedPacksAndRepacks, page, LANDR_PACK_PAGE_SIZE);
}
