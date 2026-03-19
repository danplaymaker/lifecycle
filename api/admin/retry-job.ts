import type { VercelRequest, VercelResponse } from "@vercel/node";
import { supabase } from "../../src/db/client";
import { syncWebflowEventToZoomJob } from "../../src/jobs/sync-webflow-event-to-zoom";
import { processZoomRegistrantJob } from "../../src/jobs/process-zoom-registrant";
import { generateAttendanceReportJob } from "../../src/jobs/generate-attendance-report";
import { recordAuditEvent } from "../../src/lib/audit";
import { logger } from "../../src/lib/logger";

const JOB_MAP: Record<string, { trigger: (payload: Record<string, unknown>) => Promise<unknown> }> = {
  syncWebflowEventToZoom: syncWebflowEventToZoomJob,
  processZoomRegistrant: processZoomRegistrantJob,
  generateAttendanceReport: generateAttendanceReportJob,
};

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const { jobRunId } = req.body as { jobRunId: string };
    if (!jobRunId) {
      return res.status(400).json({ error: "jobRunId is required" });
    }

    const { data: jobRun } = await supabase
      .from("job_runs")
      .select("*")
      .eq("id", jobRunId)
      .single();

    if (!jobRun) {
      return res.status(404).json({ error: "Job run not found" });
    }

    if (jobRun.status !== "failed") {
      return res.status(400).json({ error: "Only failed jobs can be retried" });
    }

    const job = JOB_MAP[jobRun.job_type];
    if (!job) {
      return res.status(400).json({ error: `Unknown job type: ${jobRun.job_type}` });
    }

    await job.trigger(jobRun.payload || {});

    await recordAuditEvent({
      event_type: "admin.job_retried",
      payload: { jobRunId, jobType: jobRun.job_type },
    });

    logger.info("Job retried", { jobRunId, jobType: jobRun.job_type });
    return res.status(200).json({ retried: true, jobRunId });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logger.error("Retry job error", { error: message });
    return res.status(500).json({ error: "Internal server error" });
  }
}
