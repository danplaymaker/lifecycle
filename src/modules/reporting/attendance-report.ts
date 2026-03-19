import { supabase } from "../../db/client";
import { getWebinarAttendees } from "../../connectors/zoom/client";
import { updateAttendance } from "../../connectors/maximiser/client";
import { applySeminarTags } from "../../connectors/activecampaign/client";
import { normalizeEmail } from "../../lib/email";
import { recordAuditEvent } from "../../lib/audit";
import { logger } from "../../lib/logger";
import type { AttendanceReport } from "../../types";

/**
 * Generate an attendance report for a seminar.
 * Fetches Zoom attendees, classifies attended/no-show, updates all systems.
 */
export async function generateAttendanceReport(
  seminarId: string
): Promise<AttendanceReport> {
  const { data: seminar } = await supabase
    .from("seminars")
    .select("*")
    .eq("id", seminarId)
    .single();

  if (!seminar) throw new Error(`Seminar not found: ${seminarId}`);
  if (!seminar.zoom_id) throw new Error(`Seminar has no Zoom ID: ${seminarId}`);

  logger.info("Generating attendance report", { seminarId, title: seminar.title });

  // Fetch Zoom attendees
  const zoomAttendees = await getWebinarAttendees(seminar.zoom_id);
  const attendedEmails = new Set(
    zoomAttendees.map((a) => normalizeEmail(a.email))
  );

  // Get all registrations for this seminar
  const { data: registrations } = await supabase
    .from("seminar_registrations")
    .select("*, contacts(*)")
    .eq("seminar_id", seminarId);

  if (!registrations) throw new Error("Failed to fetch registrations");

  const reportAttendees: AttendanceReport["attendees"] = [];

  for (const reg of registrations) {
    const contact = reg.contacts as Record<string, unknown>;
    const email = normalizeEmail(String(contact.email));
    const attended = attendedEmails.has(email);
    const status = attended ? "attended" : "no_show";

    // Update registration status
    await supabase
      .from("seminar_registrations")
      .update({
        status: attended ? "attended" : "no_show",
        attended_at: attended ? new Date().toISOString() : null,
      })
      .eq("id", reg.id);

    // Update Maximiser attendance
    if (contact.maximiser_id) {
      await updateAttendance(
        String(contact.maximiser_id),
        seminar.title,
        attended
      );
    }

    // Update ActiveCampaign tags
    if (contact.activecampaign_id && seminar.activecampaign_tag_prefix) {
      await applySeminarTags(
        String(contact.activecampaign_id),
        seminar.activecampaign_tag_prefix,
        status
      );
    }

    reportAttendees.push({
      email,
      name: `${contact.first_name || ""} ${contact.last_name || ""}`.trim(),
      status,
      company: contact.company as string | null,
      lifecycle_member: Boolean(contact.lifecycle_member),
    });
  }

  // Update seminar status
  await supabase
    .from("seminars")
    .update({ status: "completed" })
    .eq("id", seminarId);

  const totalRegistered = registrations.length;
  const totalAttended = reportAttendees.filter((a) => a.status === "attended").length;
  const totalNoShow = reportAttendees.filter((a) => a.status === "no_show").length;

  const report: AttendanceReport = {
    seminar_id: seminarId,
    seminar_title: seminar.title,
    total_registered: totalRegistered,
    total_attended: totalAttended,
    total_no_show: totalNoShow,
    attendance_rate: totalRegistered > 0 ? totalAttended / totalRegistered : 0,
    attendees: reportAttendees,
    generated_at: new Date().toISOString(),
  };

  await recordAuditEvent({
    event_type: "report.attendance_generated",
    entity_type: "seminar",
    entity_id: seminarId,
    payload: {
      total_registered: totalRegistered,
      total_attended: totalAttended,
      total_no_show: totalNoShow,
      attendance_rate: report.attendance_rate,
    },
  });

  logger.info("Attendance report generated", {
    seminarId,
    totalRegistered,
    totalAttended,
    totalNoShow,
  });

  return report;
}
