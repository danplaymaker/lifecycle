import { triggerClient } from "./trigger";
import { generateAttendanceReport } from "../modules/reporting/attendance-report";
import { startJobRun, completeJobRun, failJobRun } from "../lib/job-tracker";
import { logger } from "../lib/logger";

export const generateAttendanceReportJob = triggerClient.defineJob({
  id: "generate-attendance-report",
  name: "Generate Attendance Report",
  version: "1.0.0",
  run: async (payload: { seminarId: string }, io) => {
    const jobRunId = await startJobRun("generateAttendanceReport", payload);

    try {
      const report = await io.runTask("generate-report", () =>
        generateAttendanceReport(payload.seminarId)
      );

      await completeJobRun(jobRunId, report as unknown as Record<string, unknown>);
      logger.info("Job complete: generateAttendanceReport", {
        seminarId: payload.seminarId,
        attended: report.total_attended,
        noShow: report.total_no_show,
      });
      return report;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await failJobRun(jobRunId, message, payload);
      throw err;
    }
  },
});
