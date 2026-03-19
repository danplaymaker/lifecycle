import type { VercelRequest, VercelResponse } from "@vercel/node";
import { generateAttendanceReportJob } from "../../src/jobs/generate-attendance-report";
import { supabase } from "../../src/db/client";
import { logger } from "../../src/lib/logger";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const { seminarId } = req.body as { seminarId: string };
    if (!seminarId) {
      return res.status(400).json({ error: "seminarId is required" });
    }

    const { data: seminar } = await supabase
      .from("seminars")
      .select("id, title, zoom_id")
      .eq("id", seminarId)
      .single();

    if (!seminar) {
      return res.status(404).json({ error: "Seminar not found" });
    }

    if (!seminar.zoom_id) {
      return res.status(400).json({ error: "Seminar has no Zoom webinar linked" });
    }

    await generateAttendanceReportJob.trigger({ seminarId });

    logger.info("Attendance report generation triggered", { seminarId });
    return res.status(200).json({ triggered: true, seminarId });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logger.error("Generate report error", { error: message });
    return res.status(500).json({ error: "Internal server error" });
  }
}
