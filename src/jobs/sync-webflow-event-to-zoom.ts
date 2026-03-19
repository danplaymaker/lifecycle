import { triggerClient } from "./trigger";
import { syncWebflowEventToZoom } from "../modules/seminars/sync-webflow-to-zoom";
import { startJobRun, completeJobRun, failJobRun } from "../lib/job-tracker";
import { logger } from "../lib/logger";

export const syncWebflowEventToZoomJob = triggerClient.defineJob({
  id: "sync-webflow-event-to-zoom",
  name: "Sync Webflow Event → Zoom Webinar",
  version: "1.0.0",
  run: async (payload: { webflowPayload: Record<string, unknown> }, io) => {
    const jobRunId = await startJobRun("syncWebflowEventToZoom", payload);

    try {
      const result = await io.runTask("sync", async () => {
        return syncWebflowEventToZoom(payload.webflowPayload);
      });

      await completeJobRun(jobRunId, result);
      logger.info("Job complete: syncWebflowEventToZoom", result);
      return result;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await failJobRun(jobRunId, message, payload);
      throw err;
    }
  },
});
