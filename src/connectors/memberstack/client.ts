import { withRetry } from "../../lib/retry";
import { logger } from "../../lib/logger";

function getApiKey(): string {
  const key = process.env.MEMBERSTACK_API_KEY;
  if (!key) throw new Error("Missing MEMBERSTACK_API_KEY");
  return key;
}

function getFreePlanId(): string {
  const id = process.env.MEMBERSTACK_FREE_PLAN_ID;
  if (!id) throw new Error("Missing MEMBERSTACK_FREE_PLAN_ID");
  return id;
}

async function memberstackFetch(path: string, options: RequestInit = {}): Promise<Response> {
  const response = await fetch(`https://admin.memberstack.com/members${path}`, {
    ...options,
    headers: {
      "X-API-KEY": getApiKey(),
      "Content-Type": "application/json",
      ...options.headers,
    },
  });

  if (response.status === 429) {
    throw new Error("Memberstack rate limit exceeded");
  }

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Memberstack API error ${response.status}: ${body}`);
  }

  return response;
}

/**
 * Find a Memberstack member by email.
 */
export async function findMemberByEmail(email: string): Promise<string | null> {
  try {
    const response = await withRetry(
      () => memberstackFetch(`?email=${encodeURIComponent(email)}`),
      `memberstack.findByEmail(${email})`
    );
    const data = (await response.json()) as { data?: Array<{ id: string }> };
    return data.data?.[0]?.id ?? null;
  } catch {
    return null;
  }
}

/**
 * Create a Memberstack member with the Free Plan.
 */
export async function createMember(params: {
  email: string;
  password?: string;
  customFields?: Record<string, string>;
}): Promise<{ id: string }> {
  const response = await withRetry(
    async () => {
      const res = await memberstackFetch("", {
        method: "POST",
        body: JSON.stringify({
          email: params.email,
          password: params.password || generateTempPassword(),
          planConnections: [{ planId: getFreePlanId() }],
          customFields: params.customFields,
        }),
      });
      return res;
    },
    `memberstack.createMember(${params.email})`
  );

  const data = (await response.json()) as { data: { id: string } };
  logger.info("Created Memberstack member", { email: params.email, id: data.data.id });
  return { id: data.data.id };
}

function generateTempPassword(): string {
  const chars = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$%";
  let password = "";
  for (let i = 0; i < 16; i++) {
    password += chars[Math.floor(Math.random() * chars.length)];
  }
  return password;
}
