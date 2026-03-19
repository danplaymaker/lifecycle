import type { VercelRequest, VercelResponse } from "@vercel/node";
import { verifyWebflowSignature } from "../../src/lib/webhook-verify";
import { syncWebflowEventToZoomJob } from "../../src/jobs/sync-webflow-event-to-zoom";
import { recordAuditEvent } from "../../src/lib/audit";
import { logger } from "../../src/lib/logger";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const rawBody = JSON.stringify(req.body);
    const signature = req.headers["x-webflow-signature"] as string;
    const secret = process.env.WEBFLOW_WEBHOOK_SECRET;

    if (secret && signature) {
      if (!verifyWebflowSignature(rawBody, signature, secret)) {
        logger.warn("Invalid Webflow webhook signature");
        return res.status(401).json({ error: "Invalid signature" });
      }
    }

    const payload = req.body;
    const triggerType = payload.triggerType || payload._event;

    logger.info("Webflow webhook received", { triggerType });

    await recordAuditEvent({
      event_type: "webhook.webflow.received",
      payload: { triggerType },
    });

    // Only process collection item events related to seminars
    if (
      triggerType === "collection_item_created" ||
      triggerType === "collection_item_changed"
    ) {
      await syncWebflowEventToZoomJob.trigger({
        webflowPayload: payload,
      });
    }

    return res.status(200).json({ received: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logger.error("Webflow webhook error", { error: message });
    return res.status(500).json({ error: "Internal server error" });
  }
}
