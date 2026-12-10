import { httpFetch } from "../../http";

const ENDPOINT = "https://api3.landr.com/samples-bff/";

/** LANDR's BFF is open, but it is still a site API, so answer as the site does. */
const HEADERS = {
  "content-type": "application/json",
  origin: "https://samples.landr.com",
  referer: "https://samples.landr.com/",
};

type GraphqlBody = { variables: unknown; query: string };
type GraphqlPayload<T> = { data?: T; errors?: { message: string }[] };

/** Runs one operation against LANDR's Apollo BFF and unwraps its errors. */
export async function landrGraphql<T>(operationName: string, body: GraphqlBody): Promise<T> {
  const response = await httpFetch(`${ENDPOINT}?operationName=${operationName}`, {
    method: "POST",
    headers: HEADERS,
    body: JSON.stringify({ operationName, ...body }),
  });

  if (!response.ok) throw new Error(`LANDR ${operationName} failed (${response.status})`);

  const payload = await response.json() as GraphqlPayload<T>;
  if (payload.errors?.length) throw new Error(payload.errors[0].message);
  if (payload.data == null) throw new Error(`LANDR ${operationName} returned no data`);

  return payload.data;
}
