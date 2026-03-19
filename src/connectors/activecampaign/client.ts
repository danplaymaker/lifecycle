import { withRetry } from "../../lib/retry";
import { logger } from "../../lib/logger";

function getApiUrl(): string {
  const url = process.env.ACTIVECAMPAIGN_API_URL;
  if (!url) throw new Error("Missing ACTIVECAMPAIGN_API_URL");
  return url;
}

function getApiKey(): string {
  const key = process.env.ACTIVECAMPAIGN_API_KEY;
  if (!key) throw new Error("Missing ACTIVECAMPAIGN_API_KEY");
  return key;
}

async function acFetch(path: string, options: RequestInit = {}): Promise<Response> {
  const response = await fetch(`${getApiUrl()}/api/3${path}`, {
    ...options,
    headers: {
      "Api-Token": getApiKey(),
      "Content-Type": "application/json",
      ...options.headers,
    },
  });

  if (response.status === 429) {
    throw new Error("ActiveCampaign rate limit exceeded");
  }

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`ActiveCampaign API error ${response.status}: ${body}`);
  }

  return response;
}

/**
 * Find or create an ActiveCampaign contact by email.
 */
export async function syncContact(params: {
  email: string;
  firstName: string;
  lastName: string;
  phone?: string;
}): Promise<{ id: string }> {
  const response = await withRetry(
    async () => {
      const res = await acFetch("/contact/sync", {
        method: "POST",
        body: JSON.stringify({
          contact: {
            email: params.email,
            firstName: params.firstName,
            lastName: params.lastName,
            phone: params.phone || "",
          },
        }),
      });
      return res;
    },
    `activecampaign.syncContact(${params.email})`
  );

  const data = (await response.json()) as { contact: { id: string } };
  return { id: data.contact.id };
}

/**
 * Add a tag to a contact.
 */
export async function addTag(contactId: string, tagName: string): Promise<void> {
  // First, find or create the tag
  const tagId = await findOrCreateTag(tagName);

  await withRetry(
    async () => {
      await acFetch("/contactTags", {
        method: "POST",
        body: JSON.stringify({
          contactTag: { contact: contactId, tag: tagId },
        }),
      });
    },
    `activecampaign.addTag(${contactId}, ${tagName})`
  );

  logger.info("Added ActiveCampaign tag", { contactId, tagName });
}

/**
 * Remove a tag from a contact.
 */
export async function removeTag(contactId: string, tagName: string): Promise<void> {
  const tagId = await findOrCreateTag(tagName);

  // Get the contactTag ID
  const response = await acFetch(
    `/contacts/${contactId}/contactTags?filters[tagId]=${tagId}`
  );
  const data = (await response.json()) as { contactTags: Array<{ id: string }> };
  const contactTagId = data.contactTags?.[0]?.id;

  if (contactTagId) {
    await acFetch(`/contactTags/${contactTagId}`, { method: "DELETE" });
  }
}

async function findOrCreateTag(name: string): Promise<string> {
  // Search for existing tag
  const searchResponse = await acFetch(`/tags?search=${encodeURIComponent(name)}`);
  const searchData = (await searchResponse.json()) as { tags: Array<{ id: string; tag: string }> };
  const existing = searchData.tags.find((t) => t.tag === name);
  if (existing) return existing.id;

  // Create tag
  const createResponse = await acFetch("/tags", {
    method: "POST",
    body: JSON.stringify({ tag: { tag: name, tagType: "contact" } }),
  });
  const createData = (await createResponse.json()) as { tag: { id: string } };
  return createData.tag.id;
}

/**
 * Apply seminar-specific tags (registered, attended, no-show).
 */
export async function applySeminarTags(
  contactId: string,
  tagPrefix: string,
  status: "registered" | "attended" | "no_show"
): Promise<void> {
  await addTag(contactId, `${tagPrefix}-${status.replace("_", "-")}`);
}
