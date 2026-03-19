import { withRetry } from "../../lib/retry";
import { logger } from "../../lib/logger";
import type { NormalizedSeminar } from "../../types";

function getToken(): string {
  const token = process.env.WEBFLOW_API_TOKEN;
  if (!token) throw new Error("Missing WEBFLOW_API_TOKEN");
  return token;
}

function getCollectionId(): string {
  const id = process.env.WEBFLOW_COLLECTION_ID;
  if (!id) throw new Error("Missing WEBFLOW_COLLECTION_ID");
  return id;
}

async function webflowFetch(path: string, options: RequestInit = {}): Promise<Response> {
  const response = await fetch(`https://api.webflow.com/v2${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${getToken()}`,
      "Content-Type": "application/json",
      ...options.headers,
    },
  });

  if (response.status === 429) {
    throw new Error("Webflow rate limit exceeded");
  }

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Webflow API error ${response.status}: ${body}`);
  }

  return response;
}

/**
 * Parse a Webflow CMS item into a normalized seminar.
 */
export function parseWebflowEvent(item: Record<string, unknown>): NormalizedSeminar {
  const fields = (item.fieldData ?? item) as Record<string, unknown>;
  return {
    title: String(fields.name || fields.title || ""),
    start_time: String(fields["start-date"] || fields["start-time"] || ""),
    end_time: String(fields["end-date"] || fields["end-time"] || ""),
    description: fields.description ? String(fields.description) : undefined,
    webflow_id: String(item.id || item._id || ""),
  };
}

/**
 * Update a Webflow CMS item with Zoom details.
 */
export async function updateWebflowItem(
  itemId: string,
  fields: Record<string, unknown>
): Promise<void> {
  const collectionId = getCollectionId();
  await withRetry(
    async () => {
      await webflowFetch(`/collections/${collectionId}/items/${itemId}`, {
        method: "PATCH",
        body: JSON.stringify({ fieldData: fields }),
      });
    },
    `webflow.updateItem(${itemId})`
  );

  logger.info("Updated Webflow item", { itemId, fields });
}

/**
 * Get a single Webflow CMS item.
 */
export async function getWebflowItem(itemId: string): Promise<Record<string, unknown>> {
  const collectionId = getCollectionId();
  const response = await withRetry(
    () => webflowFetch(`/collections/${collectionId}/items/${itemId}`),
    `webflow.getItem(${itemId})`
  );
  return response.json();
}
