import type { CatalogueFilters, SearchPage } from "../types";
import { landrGraphql } from "./client";
import { LandrPage, mapLandrPage } from "./map";
import { landrQuery } from "./query";

export const LANDR_PAGE_SIZE = 50;

const SAMPLE_SELECTION = `guid
      name
      bpm
      duration
      sampleState
      sampleType
      waveformUrl
      key { root quality }
      pack { guid name slug artworkUrl artist { name } label { name } genres { code } }
      classifiers { code type isPackClassifier }`;

const SAMPLES_QUERY = `query PaginatedSamples($take: Int = 1, $page: Int = 0, $query: String, $offset: Int) {
  paginatedSamples(take: $take, page: $page, query: $query, offset: $offset) {
    data {
      ${SAMPLE_SELECTION}
    }
    meta { totalRecords }
  }
}`;

const PACK_SAMPLES_QUERY = `query PaginatedPackSamples($packGuid: ID, $take: Int = 1, $page: Int = 0, $query: String, $offset: Int) {
  paginatedPackSamples(packGuid: $packGuid, take: $take, page: $page, query: $query, offset: $offset) {
    data {
      ${SAMPLE_SELECTION}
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
  const packGuid = filters.packFilter?.source === "landr" ? filters.packFilter.uuid : undefined;
  if (packGuid != null) {
    return landrPackSamples(packGuid, page, landrQuery(filters, query, randomSeed));
  }

  const data = await landrGraphql<{ paginatedSamples: LandrPage }>("PaginatedSamples", {
    variables: {
      take: LANDR_PAGE_SIZE,
      page,
      offset: (page - 1) * LANDR_PAGE_SIZE,
      query: landrQuery(filters, query, randomSeed),
    },
    query: SAMPLES_QUERY,
  });

  return mapLandrPage(data.paginatedSamples, page, LANDR_PAGE_SIZE);
}

/** Lists one page of a LANDR pack's samples; `query` may narrow the pack further. */
export async function landrPackSamples(
  packGuid: string,
  page: number,
  query = "",
): Promise<SearchPage> {
  const data = await landrGraphql<{ paginatedPackSamples: LandrPage }>("PaginatedPackSamples", {
    variables: {
      packGuid,
      take: LANDR_PAGE_SIZE,
      page,
      offset: (page - 1) * LANDR_PAGE_SIZE,
      query,
    },
    query: PACK_SAMPLES_QUERY,
  });

  return mapLandrPage(data.paginatedPackSamples, page, LANDR_PAGE_SIZE);
}
