import type { VercelRequest, VercelResponse } from "@vercel/node";
import { verifyZoomWebhook } from "../../src/lib/webhook-verify";
import { parseZoomRegistrant, extractWebinarId } from "../../src/connectors/zoom/client";
import { processZoomRegistrantJob } from "../../src/jobs/process-zoom-registrant";
import { generateAttendanceReportJob } from "../../src/jobs/generate-attendance-report";
import { supabase } from "../../src/db/client";
import { recordAuditEvent } from "../../src/lib/audit";
import { logger } from "../../src/lib/logger";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const payload = req.body;
    const secretToken = process.env.ZOOM_WEBHOOK_SECRET_TOKEN || "";

    // Handle Zoom endpoint validation challenge
    const verification = verifyZoomWebhook(payload, secretToken);
    if (verification.isChallenge) {
      return res.status(200).json({
        plainToken: (payload.payload as Record<string, unknown>)?.plainToken,
        encryptedToken: verification.challengeResponse,
      });
    }

    const event = payload.event as string;
    logger.info("Zoom webhook received", { event });

    await recordAuditEvent({
      event_type: "webhook.zoom.received",
      payload: { event },
    });

    if (event === "webinar.registration_created") {
      const webinarId = extractWebinarId(payload.payload);
      const registrant = parseZoomRegistrant(payload.payload);

      // Find seminar by Zoom ID
      const { data: seminar } = await supabase
        .from("seminars")
        .select("id")
        .eq("zoom_id", webinarId)
        .single();

      if (seminar) {
        await processZoomRegistrantJob.trigger({
          seminarId: seminar.id,
          registrant,
        });
      } else {
        logger.warn("Zoom webhook for unknown seminar", { webinarId });
      }
    }

    if (event === "webinar.ended") {
      const webinarId = extractWebinarId(payload.payload);

      const { data: seminar } = await supabase
        .from("seminars")
        .select("id")
        .eq("zoom_id", webinarId)
        .single();

      if (seminar) {
        await generateAttendanceReportJob.trigger({
          seminarId: seminar.id,
        });
      }
    }

    return res.status(200).json({ received: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logger.error("Zoom webhook error", { error: message });
    return res.status(500).json({ error: "Internal server error" });
  }
}
