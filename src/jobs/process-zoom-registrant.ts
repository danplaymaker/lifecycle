import { triggerClient } from "./trigger";
import { processRegistrant } from "../modules/registrations/process-registrant";
import { classifyRegistrant } from "../modules/registrations/classify-registrant";
import { provisionMemberstackAccess } from "../modules/provisioning/provision-memberstack";
import { syncToMaximiser, syncToActiveCampaign } from "../modules/registrations/sync-to-crm";
import { startJobRun, completeJobRun, failJobRun } from "../lib/job-tracker";
import { logger } from "../lib/logger";
import type { NormalizedRegistrant } from "../types";

export const processZoomRegistrantJob = triggerClient.defineJob({
  id: "process-zoom-registrant",
  name: "Process Zoom Registrant",
  version: "1.0.0",
  run: async (
    payload: { seminarId: string; registrant: NormalizedRegistrant },
    io
  ) => {
    const jobRunId = await startJobRun("processZoomRegistrant", payload);

    try {
      // Step 1: Process registrant (upsert contact + registration)
      const { contactId, registrationId } = await io.runTask(
        "process-registrant",
        () => processRegistrant(payload.seminarId, payload.registrant)
      );

      // Step 2: Classify
      const classification = await io.runTask("classify", () =>
        classifyRegistrant(contactId)
      );

      // Step 3: Provision if non-member or unknown
      if (classification === "non-member" || classification === "unknown") {
        await io.runTask("provision", () =>
          provisionMemberstackAccess(contactId, registrationId)
        );
      } else {
        // Mark as not required for members
        const { supabase } = await import("../db/client");
        await supabase
          .from("seminar_registrations")
          .update({ provisioning_status: "not_required" })
          .eq("id", registrationId);
      }

      // Step 4: Sync to CRM + ActiveCampaign
      await io.runTask("sync-maximiser", () =>
        syncToMaximiser(contactId, payload.seminarId)
      );
      await io.runTask("sync-activecampaign", () =>
        syncToActiveCampaign(contactId, payload.seminarId)
      );

      const result = { contactId, registrationId, classification };
      await completeJobRun(jobRunId, result);
      logger.info("Job complete: processZoomRegistrant", result);
      return result;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await failJobRun(jobRunId, message, payload);
      throw err;
    }
  },
});
