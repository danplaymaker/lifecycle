import type { VercelRequest, VercelResponse } from "@vercel/node";
import { supabase } from "../../src/db/client";
import { normalizeEmail } from "../../src/lib/email";
import { createMapping } from "../../src/lib/idempotency";
import { recordAuditEvent } from "../../src/lib/audit";
import { logger } from "../../src/lib/logger";

interface MemberstackMember {
  id: string;
  email: string;
  metaData?: Record<string, unknown>;
  stripeCustomerId?: string;
}

interface MemberstackPlanConnection {
  planId: string;
  status: string;
}

function extractMember(payload: Record<string, unknown>): MemberstackMember | null {
  // member.plan.added uses payload.member
  const member = (payload.payload as Record<string, unknown>)?.member as MemberstackMember
    // member.created / member.updated use payload.data
    ?? payload.data as MemberstackMember;
  if (!member?.email) return null;
  return member;
}

function extractPlanConnection(payload: Record<string, unknown>): MemberstackPlanConnection | null {
  const pc = (payload.payload as Record<string, unknown>)?.planConnection as MemberstackPlanConnection;
  return pc ?? null;
}

async function upsertContactFromMemberstack(
  member: MemberstackMember,
  planConnection: MemberstackPlanConnection | null
): Promise<void> {
  const email = normalizeEmail(member.email);
  const { data: contact } = await supabase
    .from("contacts")
    .select("id")
    .eq("email", email)
    .maybeSingle();

  if (contact) {
    await supabase
      .from("contacts")
      .update({
        memberstack_id: member.id,
        lifecycle_member: true,
      })
      .eq("id", contact.id);

    await createMapping(contact.id, "memberstack", member.id, "contact");

    logger.info("Contact linked to Memberstack", {
      email,
      memberstackId: member.id,
      planId: planConnection?.planId,
    });
  } else {
    logger.warn("Memberstack webhook for unknown contact", {
      email,
      memberstackId: member.id,
    });
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const payload = req.body;
    const event = payload.event as string;

    logger.info("Memberstack webhook received", { event });

    await recordAuditEvent({
      event_type: "webhook.memberstack.received",
      payload: { event, raw: payload },
    });

    if (
      event === "member.created" ||
      event === "member.updated" ||
      event === "member.plan.added"
    ) {
      const member = extractMember(payload);
      const planConnection = extractPlanConnection(payload);

      if (member) {
        await upsertContactFromMemberstack(member, planConnection);
      } else {
        logger.warn("Could not extract member from webhook payload", { event });
      }
    }

    return res.status(200).json({ received: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logger.error("Memberstack webhook error", { error: message });
    return res.status(500).json({ error: "Internal server error" });
  }
}
