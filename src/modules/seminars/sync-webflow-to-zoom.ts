import { supabase } from "../../db/client";
import { parseWebflowEvent, updateWebflowItem } from "../../connectors/webflow/client";
import { createWebinar, updateWebinar } from "../../connectors/zoom/client";
import { findExistingMapping, createMapping } from "../../lib/idempotency";
import { recordAuditEvent } from "../../lib/audit";
import { logger } from "../../lib/logger";

/**
 * Sync a Webflow event to a Zoom webinar.
 * Creates a new webinar or updates an existing one.
 * Writes the Zoom join URL back to Webflow.
 */
export async function syncWebflowEventToZoom(
  webflowPayload: Record<string, unknown>
): Promise<{ seminarId: string; zoomId: string }> {
  const event = parseWebflowEvent(webflowPayload);
  logger.info("Syncing Webflow event to Zoom", { title: event.title, webflow_id: event.webflow_id });

  if (!event.webflow_id || !event.title || !event.start_time || !event.end_time) {
    throw new Error("Invalid Webflow event: missing required fields");
  }

  // Check if seminar already exists (idempotency)
  const existingId = await findExistingMapping("webflow", event.webflow_id, "seminar");

  if (existingId) {
    // Update existing seminar
    const { data: seminar } = await supabase
      .from("seminars")
      .select("*")
      .eq("id", existingId)
      .single();

    if (seminar?.zoom_id) {
      const durationMs = new Date(event.end_time).getTime() - new Date(event.start_time).getTime();
      const durationMin = Math.round(durationMs / 60000);

      await updateWebinar(seminar.zoom_id, {
        topic: event.title,
        start_time: event.start_time,
        duration: durationMin,
      });

      await supabase
        .from("seminars")
        .update({
          title: event.title,
          start_time: event.start_time,
          end_time: event.end_time,
        })
        .eq("id", existingId);

      await recordAuditEvent({
        event_type: "seminar.updated",
        entity_type: "seminar",
        entity_id: existingId,
        payload: { webflow_id: event.webflow_id, zoom_id: seminar.zoom_id },
      });

      return { seminarId: existingId, zoomId: seminar.zoom_id };
    }
  }

  // Create new Zoom webinar
  const durationMs = new Date(event.end_time).getTime() - new Date(event.start_time).getTime();
  const durationMin = Math.max(Math.round(durationMs / 60000), 30);

  const webinar = await createWebinar({
    topic: event.title,
    start_time: event.start_time,
    duration: durationMin,
    agenda: event.description,
  });

  // Generate tag prefix from title
  const tagPrefix = event.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");

  // Upsert seminar in DB
  const { data: seminar, error } = await supabase
    .from("seminars")
    .upsert(
      {
        ...(existingId ? { id: existingId } : {}),
        webflow_id: event.webflow_id,
        zoom_id: webinar.id,
        title: event.title,
        start_time: event.start_time,
        end_time: event.end_time,
        status: "scheduled",
        activecampaign_tag_prefix: tagPrefix,
      },
      { onConflict: "webflow_id" }
    )
    .select("id")
    .single();

  if (error || !seminar) {
    throw new Error(`Failed to upsert seminar: ${error?.message}`);
  }

  // Create system mappings
  await createMapping(seminar.id, "webflow", event.webflow_id, "seminar");
  await createMapping(seminar.id, "zoom", webinar.id, "seminar");

  // Write Zoom details back to Webflow
  await updateWebflowItem(event.webflow_id, {
    "zoom-webinar-id": webinar.id,
    "zoom-join-url": webinar.join_url,
    "zoom-registration-url": webinar.registration_url,
  });

  await recordAuditEvent({
    event_type: "seminar.created",
    entity_type: "seminar",
    entity_id: seminar.id,
    payload: {
      webflow_id: event.webflow_id,
      zoom_id: webinar.id,
      title: event.title,
    },
  });

  logger.info("Webflow→Zoom sync complete", { seminarId: seminar.id, zoomId: webinar.id });
  return { seminarId: seminar.id, zoomId: webinar.id };
}
