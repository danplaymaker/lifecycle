import { supabase } from "../db/client";
import { logger } from "./logger";

export async function startJobRun(
  jobType: string,
  payload: Record<string, unknown>
): Promise<string> {
  const { data, error } = await supabase
    .from("job_runs")
    .insert({
      job_type: jobType,
      status: "running",
      payload,
      started_at: new Date().toISOString(),
    })
    .select("id")
    .single();

  if (error || !data) {
    logger.error("Failed to create job run", { jobType, error: error?.message });
    throw new Error(`Failed to create job run: ${error?.message}`);
  }

  return data.id;
}

export async function completeJobRun(
  jobRunId: string,
  result: Record<string, unknown>
): Promise<void> {
  await supabase
    .from("job_runs")
    .update({
      status: "completed",
      result,
      completed_at: new Date().toISOString(),
    })
    .eq("id", jobRunId);
}

export async function failJobRun(
  jobRunId: string,
  error: string,
  context?: Record<string, unknown>
): Promise<void> {
  await supabase
    .from("job_runs")
    .update({
      status: "failed",
      error,
      completed_at: new Date().toISOString(),
    })
    .eq("id", jobRunId);

  await supabase.from("sync_failures").insert({
    job_run_id: jobRunId,
    job_type: "unknown",
    error,
    context: context ?? null,
  });
}
