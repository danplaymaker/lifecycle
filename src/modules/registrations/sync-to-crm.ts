import { supabase } from "../../db/client";
import { updateContact as updateMaximiserContact } from "../../connectors/maximiser/client";
import { syncContact as syncAcContact, applySeminarTags } from "../../connectors/activecampaign/client";
import { normalizeEmail } from "../../lib/email";
import { createMapping } from "../../lib/idempotency";
import { recordAuditEvent } from "../../lib/audit";
import { logger } from "../../lib/logger";

/**
 * Sync a contact to Maximiser CRM after registration.
 */
export async function syncToMaximiser(
  contactId: string,
  seminarId: string
): Promise<void> {
  const { data: contact } = await supabase
    .from("contacts")
    .select("*")
    .eq("id", contactId)
    .single();

  if (!contact) throw new Error(`Contact not found: ${contactId}`);

  const { data: seminar } = await supabase
    .from("seminars")
    .select("title")
    .eq("id", seminarId)
    .single();

  if (!contact.maximiser_id) {
    logger.warn("No Maximiser ID for contact, skipping CRM sync", { contactId });
    return;
  }

  await updateMaximiserContact(contact.maximiser_id, {
    lastRegisteredSeminar: seminar?.title,
    lastRegisteredDate: new Date().toISOString(),
  });

  await recordAuditEvent({
    event_type: "contact.synced_to_maximiser",
    entity_type: "contact",
    entity_id: contactId,
    payload: { maximiserId: contact.maximiser_id, seminarId },
  });

  logger.info("Synced to Maximiser", { contactId, maximiserId: contact.maximiser_id });
}

/**
 * Sync a contact to ActiveCampaign with seminar registration tags.
 */
export async function syncToActiveCampaign(
  contactId: string,
  seminarId: string
): Promise<void> {
  const { data: contact } = await supabase
    .from("contacts")
    .select("*")
    .eq("id", contactId)
    .single();

  if (!contact) throw new Error(`Contact not found: ${contactId}`);

  const email = normalizeEmail(contact.email);

  // Sync contact
  const acContact = await syncAcContact({
    email,
    firstName: contact.first_name || "",
    lastName: contact.last_name || "",
    phone: contact.phone || undefined,
  });

  // Update AC ID if not already stored
  if (!contact.activecampaign_id) {
    await supabase
      .from("contacts")
      .update({ activecampaign_id: acContact.id })
      .eq("id", contactId);
    await createMapping(contactId, "activecampaign", acContact.id, "contact");
  }

  // Apply seminar tags
  const { data: seminar } = await supabase
    .from("seminars")
    .select("activecampaign_tag_prefix")
    .eq("id", seminarId)
    .single();

  if (seminar?.activecampaign_tag_prefix) {
    await applySeminarTags(
      contact.activecampaign_id || acContact.id,
      seminar.activecampaign_tag_prefix,
      "registered"
    );
  }

  await recordAuditEvent({
    event_type: "contact.synced_to_activecampaign",
    entity_type: "contact",
    entity_id: contactId,
    payload: { activecampaignId: acContact.id, seminarId },
  });

  logger.info("Synced to ActiveCampaign", { contactId, acId: acContact.id });
}
