import { withRetry } from "../../lib/retry";
import { logger } from "../../lib/logger";

function getApiUrl(): string {
  const url = process.env.MAXIMISER_API_URL;
  if (!url) throw new Error("Missing MAXIMISER_API_URL");
  return url;
}

function getApiKey(): string {
  const key = process.env.MAXIMISER_API_KEY;
  if (!key) throw new Error("Missing MAXIMISER_API_KEY");
  return key;
}

async function maximiserFetch(path: string, options: RequestInit = {}): Promise<Response> {
  const response = await fetch(`${getApiUrl()}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${getApiKey()}`,
      "Content-Type": "application/json",
      ...options.headers,
    },
  });

  if (response.status === 429) {
    throw new Error("Maximiser rate limit exceeded");
  }

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Maximiser API error ${response.status}: ${body}`);
  }

  return response;
}

export interface MaximiserContact {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  company?: string;
  postcode?: string;
  phone?: string;
}

/**
 * Search for a contact in Maximiser by email.
 */
export async function findContactByEmail(email: string): Promise<MaximiserContact | null> {
  try {
    const response = await withRetry(
      () => maximiserFetch(`/contacts?email=${encodeURIComponent(email)}`),
      `maximiser.findContact(${email})`
    );
    const data = (await response.json()) as { data?: MaximiserContact[] };
    return data.data?.[0] ?? null;
  } catch {
    return null;
  }
}

/**
 * Create a contact in Maximiser CRM.
 */
export async function createContact(params: {
  email: string;
  firstName: string;
  lastName: string;
  company?: string;
  postcode?: string;
  phone?: string;
}): Promise<{ id: string }> {
  const response = await withRetry(
    async () => {
      const res = await maximiserFetch("/contacts", {
        method: "POST",
        body: JSON.stringify(params),
      });
      return res;
    },
    `maximiser.createContact(${params.email})`
  );

  const data = (await response.json()) as { data: { id: string } };
  logger.info("Created Maximiser contact", { email: params.email, id: data.data.id });
  return { id: data.data.id };
}

/**
 * Update a contact in Maximiser CRM.
 */
export async function updateContact(
  contactId: string,
  params: Record<string, unknown>
): Promise<void> {
  await withRetry(
    () =>
      maximiserFetch(`/contacts/${contactId}`, {
        method: "PATCH",
        body: JSON.stringify(params),
      }),
    `maximiser.updateContact(${contactId})`
  );
}

/**
 * Update attendance data for a contact in Maximiser.
 */
export async function updateAttendance(
  contactId: string,
  seminarTitle: string,
  attended: boolean
): Promise<void> {
  await updateContact(contactId, {
    lastSeminar: seminarTitle,
    lastSeminarAttended: attended,
    lastSeminarDate: new Date().toISOString(),
  });
}

/**
 * Assign a BDM based on the contact's postcode.
 * In production, this would look up a postcode→BDM mapping table.
 */
export async function assignBdmByPostcode(
  contactId: string,
  postcode: string
): Promise<void> {
  // Placeholder: In production, look up BDM from postcode mapping
  logger.info("BDM assignment requested", { contactId, postcode });
  await updateContact(contactId, { bdmAssignmentPostcode: postcode });
}
