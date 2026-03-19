// ─── Database entity types ───

export interface Seminar {
  id: string;
  webflow_id: string | null;
  zoom_id: string | null;
  title: string;
  start_time: string;
  end_time: string;
  status: "draft" | "scheduled" | "live" | "completed" | "cancelled";
  activecampaign_tag_prefix: string | null;
  created_at: string;
  updated_at: string;
}

export interface Contact {
  id: string;
  email: string;
  first_name: string | null;
  last_name: string | null;
  company: string | null;
  postcode: string | null;
  phone: string | null;
  memberstack_id: string | null;
  maximiser_id: string | null;
  activecampaign_id: string | null;
  lifecycle_member: boolean;
  created_at: string;
  updated_at: string;
}

export interface SeminarRegistration {
  id: string;
  seminar_id: string;
  contact_id: string;
  zoom_registrant_id: string | null;
  status: "registered" | "attended" | "no_show" | "cancelled";
  provisioning_status: "pending" | "not_required" | "provisioned" | "failed";
  registered_at: string;
  attended_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface SystemMapping {
  id: string;
  internal_id: string;
  external_system: ExternalSystem;
  external_id: string;
  entity_type: "seminar" | "contact" | "registration";
  created_at: string;
}

export interface JobRun {
  id: string;
  job_type: string;
  status: "pending" | "running" | "completed" | "failed";
  payload: Record<string, unknown> | null;
  result: Record<string, unknown> | null;
  error: string | null;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
}

export interface AuditEvent {
  id: string;
  event_type: string;
  entity_type: string | null;
  entity_id: string | null;
  actor: string;
  payload: Record<string, unknown> | null;
  created_at: string;
}

export interface SyncFailure {
  id: string;
  job_run_id: string | null;
  job_type: string;
  entity_id: string | null;
  error: string;
  context: Record<string, unknown> | null;
  resolved: boolean;
  resolved_at: string | null;
  created_at: string;
}

// ─── Enums / unions ───

export type ExternalSystem =
  | "webflow"
  | "zoom"
  | "memberstack"
  | "maximiser"
  | "activecampaign";

export type ContactClassification = "member" | "non-member" | "unknown";

// ─── Connector normalized types ───

export interface NormalizedSeminar {
  title: string;
  start_time: string;
  end_time: string;
  description?: string;
  webflow_id?: string;
}

export interface NormalizedRegistrant {
  email: string;
  first_name: string;
  last_name: string;
  company?: string;
  postcode?: string;
  phone?: string;
  zoom_registrant_id?: string;
}

export interface NormalizedAttendee {
  email: string;
  first_name: string;
  last_name: string;
  join_time: string;
  leave_time: string;
  duration_minutes: number;
}

export interface AttendanceReport {
  seminar_id: string;
  seminar_title: string;
  total_registered: number;
  total_attended: number;
  total_no_show: number;
  attendance_rate: number;
  attendees: Array<{
    email: string;
    name: string;
    status: "attended" | "no_show";
    company: string | null;
    lifecycle_member: boolean;
  }>;
  generated_at: string;
}
