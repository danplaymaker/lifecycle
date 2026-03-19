import { supabase } from "../db/client";
import { logger } from "./logger";

export async function recordAuditEvent(params: {
  event_type: string;
  entity_type?: string;
  entity_id?: string;
  actor?: string;
  payload?: Record<string, unknown>;
}): Promise<void> {
  const { error } = await supabase.from("audit_events").insert({
    event_type: params.event_type,
    entity_type: params.entity_type ?? null,
    entity_id: params.entity_id ?? null,
    actor: params.actor ?? "system",
    payload: params.payload ?? null,
  });

  if (error) {
    logger.error("Failed to record audit event", {
      event_type: params.event_type,
      error: error.message,
    });
  }
}
