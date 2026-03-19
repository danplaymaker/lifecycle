import { triggerClient } from "./trigger";
import { supabase } from "../db/client";
import { getWebinarRegistrants } from "../connectors/zoom/client";
import { processRegistrant } from "../modules/registrations/process-registrant";
import { normalizeEmail } from "../lib/email";
import { startJobRun, completeJobRun, failJobRun } from "../lib/job-tracker";
import { logger } from "../lib/logger";

/**
 * Reconciliation job: polls Zoom for registrants that may have been
 * missed due to webhook gaps.
 */
export const reconcileMissedWebhooksJob = triggerClient.defineJob({
  id: "reconcile-missed-webhooks",
  name: "Reconcile Missed Webhooks",
  version: "1.0.0",
  run: async (_payload: Record<string, never>, io) => {
    const jobRunId = await startJobRun("reconcileMissedWebhooks", {});

    try {
      // Get all active/scheduled seminars with Zoom IDs
      const { data: seminars } = await supabase
        .from("seminars")
        .select("id, zoom_id, title")
        .in("status", ["scheduled", "live"])
        .not("zoom_id", "is", null);

      if (!seminars?.length) {
        await completeJobRun(jobRunId, { message: "No active seminars" });
        return;
      }

      let totalReconciled = 0;

      for (const seminar of seminars) {
        if (!seminar.zoom_id) continue;

        await io.runTask(`reconcile-${seminar.id}`, async () => {
          const zoomRegistrants = await getWebinarRegistrants(seminar.zoom_id!);

          // Get existing registrations
          const { data: existingRegs } = await supabase
            .from("seminar_registrations")
            .select("contacts(email)")
            .eq("seminar_id", seminar.id);

          const existingEmails = new Set(
            (existingRegs || []).map((r) => {
              const contact = r.contacts as Record<string, string>;
              return normalizeEmail(contact.email);
            })
          );

          // Process any missing registrants
          for (const reg of zoomRegistrants) {
            if (!existingEmails.has(normalizeEmail(reg.email))) {
              await processRegistrant(seminar.id, reg);
              totalReconciled++;
              logger.info("Reconciled missed registrant", {
                email: reg.email,
                seminarId: seminar.id,
              });
            }
          }
        });
      }

      const result = { totalReconciled };
      await completeJobRun(jobRunId, result);
      logger.info("Reconciliation complete", result);
      return result;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await failJobRun(jobRunId, message);
      throw err;
    }
  },
});
