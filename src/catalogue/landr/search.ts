import type { CatalogueFilters, SearchPage } from "../types";
import { landrGraphql } from "./client";
import { LandrPage, mapLandrPage } from "./map";
import { landrQuery } from "./query";

export const LANDR_PAGE_SIZE = 50;

const QUERY = `query PaginatedSamples($take: Int = 1, $page: Int = 0, $query: String, $offset: Int) {
  paginatedSamples(take: $take, page: $page, query: $query, offset: $offset) {
    data {
      guid
      name
      bpm
      duration
      sampleState
      sampleType
      waveformUrl
      key { root quality }
      pack { guid name slug artworkUrl artist { name } label { name } }
      classifiers { code type isPackClassifier }
    }
    meta { totalRecords }
  }
}`;

/** Searches LANDR's sample catalogue anonymously; previews are fetched separately. */
export async function searchLandr(
  filters: CatalogueFilters,
  query: string,
  page: number,
  randomSeed: string,
): Promise<SearchPage> {
  const data = await landrGraphql<{ paginatedSamples: LandrPage }>("PaginatedSamples", {
    variables: {
      take: LANDR_PAGE_SIZE,
      page,
      offset: (page - 1) * LANDR_PAGE_SIZE,
      query: landrQuery(filters, query, randomSeed),
    },
    query: QUERY,
  });

  return mapLandrPage(data.paginatedSamples, page, LANDR_PAGE_SIZE);
}
