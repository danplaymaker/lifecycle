import { withRetry } from "../../lib/retry";
import { logger } from "../../lib/logger";
import type { NormalizedRegistrant, NormalizedAttendee } from "../../types";

let cachedToken: { token: string; expiresAt: number } | null = null;

async function getAccessToken(): Promise<string> {
  if (cachedToken && Date.now() < cachedToken.expiresAt) {
    return cachedToken.token;
  }

  const accountId = process.env.ZOOM_ACCOUNT_ID;
  const clientId = process.env.ZOOM_CLIENT_ID;
  const clientSecret = process.env.ZOOM_CLIENT_SECRET;
  if (!accountId || !clientId || !clientSecret) {
    throw new Error("Missing Zoom OAuth credentials");
  }

  const credentials = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
  const response = await fetch("https://zoom.us/oauth/token", {
    method: "POST",
    headers: {
      Authorization: `Basic ${credentials}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: `grant_type=account_credentials&account_id=${accountId}`,
  });

  if (!response.ok) {
    throw new Error(`Zoom OAuth error: ${response.status}`);
  }

  const data = (await response.json()) as { access_token: string; expires_in: number };
  cachedToken = {
    token: data.access_token,
    expiresAt: Date.now() + (data.expires_in - 60) * 1000,
  };
  return cachedToken.token;
}

async function zoomFetch(path: string, options: RequestInit = {}): Promise<Response> {
  const token = await getAccessToken();
  const response = await fetch(`https://api.zoom.us/v2${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...options.headers,
    },
  });

  if (response.status === 429) {
    throw new Error("Zoom rate limit exceeded");
  }

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Zoom API error ${response.status}: ${body}`);
  }

  return response;
}

/**
 * Create a Zoom webinar.
 */
export async function createWebinar(params: {
  topic: string;
  start_time: string;
  duration: number;
  agenda?: string;
}): Promise<{ id: string; join_url: string; registration_url: string }> {
  const response = await withRetry(
    async () => {
      const res = await zoomFetch("/users/me/webinars", {
        method: "POST",
        body: JSON.stringify({
          topic: params.topic,
          type: 5, // Scheduled webinar
          start_time: params.start_time,
          duration: params.duration,
          agenda: params.agenda,
          settings: {
            approval_type: 0, // Automatic
            registration_type: 1,
            auto_recording: "cloud",
          },
        }),
      });
      return res;
    },
    "zoom.createWebinar"
  );

  const data = (await response.json()) as {
    id: number;
    join_url: string;
    registration_url: string;
  };

  logger.info("Created Zoom webinar", { id: data.id });
  return {
    id: String(data.id),
    join_url: data.join_url,
    registration_url: data.registration_url,
  };
}

/**
 * Update an existing Zoom webinar.
 */
export async function updateWebinar(
  webinarId: string,
  params: { topic?: string; start_time?: string; duration?: number }
): Promise<void> {
  await withRetry(
    () =>
      zoomFetch(`/webinars/${webinarId}`, {
        method: "PATCH",
        body: JSON.stringify(params),
      }),
    `zoom.updateWebinar(${webinarId})`
  );
}

/**
 * Get webinar registrants.
 */
export async function getWebinarRegistrants(
  webinarId: string
): Promise<NormalizedRegistrant[]> {
  const registrants: NormalizedRegistrant[] = [];
  let nextPageToken = "";

  do {
    const query = nextPageToken ? `?next_page_token=${nextPageToken}` : "";
    const response = await withRetry(
      () => zoomFetch(`/webinars/${webinarId}/registrants${query}`),
      `zoom.getRegistrants(${webinarId})`
    );

    const data = (await response.json()) as {
      registrants: Array<Record<string, string>>;
      next_page_token: string;
    };

    for (const r of data.registrants) {
      registrants.push({
        email: r.email,
        first_name: r.first_name,
        last_name: r.last_name,
        company: r.org || undefined,
        phone: r.phone || undefined,
        zoom_registrant_id: r.id,
      });
    }

    nextPageToken = data.next_page_token || "";
  } while (nextPageToken);

  return registrants;
}

/**
 * Get webinar attendees (post-event).
 */
export async function getWebinarAttendees(
  webinarId: string
): Promise<NormalizedAttendee[]> {
  const attendees: NormalizedAttendee[] = [];
  let nextPageToken = "";

  do {
    const query = nextPageToken ? `?next_page_token=${nextPageToken}` : "";
    const response = await withRetry(
      () => zoomFetch(`/past_webinars/${webinarId}/participants${query}`),
      `zoom.getAttendees(${webinarId})`
    );

    const data = (await response.json()) as {
      participants: Array<Record<string, string | number>>;
      next_page_token: string;
    };

    for (const p of data.participants) {
      attendees.push({
        email: String(p.user_email || p.email),
        first_name: String(p.name || "").split(" ")[0] || "",
        last_name: String(p.name || "").split(" ").slice(1).join(" ") || "",
        join_time: String(p.join_time),
        leave_time: String(p.leave_time),
        duration_minutes: Number(p.duration) || 0,
      });
    }

    nextPageToken = String(data.next_page_token || "");
  } while (nextPageToken);

  return attendees;
}

/**
 * Parse Zoom webhook registrant data.
 */
export function parseZoomRegistrant(payload: Record<string, unknown>): NormalizedRegistrant {
  const registrant = (payload.object as Record<string, unknown>)?.registrant as Record<
    string,
    string
  >;
  return {
    email: registrant.email,
    first_name: registrant.first_name,
    last_name: registrant.last_name,
    company: registrant.org || undefined,
    phone: registrant.phone || undefined,
    zoom_registrant_id: registrant.id,
  };
}

/**
 * Extract webinar ID from a Zoom webhook payload.
 */
export function extractWebinarId(payload: Record<string, unknown>): string {
  const obj = payload.object as Record<string, unknown>;
  return String(obj?.id || obj?.webinar_id || "");
}
