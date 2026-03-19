import type { VercelRequest, VercelResponse } from "@vercel/node";
import { supabase } from "../../src/db/client";
import { normalizeEmail } from "../../src/lib/email";
import { createMapping } from "../../src/lib/idempotency";
import { recordAuditEvent } from "../../src/lib/audit";
import { logger } from "../../src/lib/logger";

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
      payload: { event },
    });

    if (event === "member.created" || event === "member.updated") {
      const member = payload.data as Record<string, string>;
      const email = normalizeEmail(member.email || "");

      if (email) {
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
        }
      }
    }

    return res.status(200).json({ received: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logger.error("Memberstack webhook error", { error: message });
    return res.status(500).json({ error: "Internal server error" });
  }
}
