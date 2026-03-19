import { supabase } from "../../db/client";
import { normalizeEmail } from "../../lib/email";
import { recordAuditEvent } from "../../lib/audit";
import { logger } from "../../lib/logger";
import type { NormalizedRegistrant } from "../../types";

/**
 * Process a Zoom registrant: upsert contact + create registration.
 * Returns the contact ID and registration ID.
 */
export async function processRegistrant(
  seminarId: string,
  registrant: NormalizedRegistrant
): Promise<{ contactId: string; registrationId: string }> {
  const email = normalizeEmail(registrant.email);
  logger.info("Processing registrant", { email, seminarId });

  // Upsert contact (email is unique key)
  const { data: contact, error: contactError } = await supabase
    .from("contacts")
    .upsert(
      {
        email,
        first_name: registrant.first_name,
        last_name: registrant.last_name,
        company: registrant.company || null,
        phone: registrant.phone || null,
        postcode: registrant.postcode || null,
      },
      { onConflict: "email", ignoreDuplicates: false }
    )
    .select("id")
    .single();

  if (contactError || !contact) {
    throw new Error(`Failed to upsert contact: ${contactError?.message}`);
  }

  // Create registration (seminar_id + contact_id is unique)
  const { data: registration, error: regError } = await supabase
    .from("seminar_registrations")
    .upsert(
      {
        seminar_id: seminarId,
        contact_id: contact.id,
        zoom_registrant_id: registrant.zoom_registrant_id || null,
        status: "registered",
        provisioning_status: "pending",
      },
      { onConflict: "seminar_id,contact_id" }
    )
    .select("id")
    .single();

  if (regError || !registration) {
    throw new Error(`Failed to upsert registration: ${regError?.message}`);
  }

  await recordAuditEvent({
    event_type: "registration.created",
    entity_type: "registration",
    entity_id: registration.id,
    payload: { email, seminarId, contactId: contact.id },
  });

  return { contactId: contact.id, registrationId: registration.id };
}
