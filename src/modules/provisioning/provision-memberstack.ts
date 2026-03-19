import { supabase } from "../../db/client";
import { createMember, findMemberByEmail } from "../../connectors/memberstack/client";
import { updateContact as updateMaximiserContact } from "../../connectors/maximiser/client";
import { syncContact as syncAcContact, applySeminarTags } from "../../connectors/activecampaign/client";
import { normalizeEmail } from "../../lib/email";
import { createMapping } from "../../lib/idempotency";
import { recordAuditEvent } from "../../lib/audit";
import { logger } from "../../lib/logger";

/**
 * Provision Memberstack access for a non-member registrant.
 * - Creates Memberstack account (Free Plan)
 * - Updates CRM
 * - Tags in ActiveCampaign
 */
export async function provisionMemberstackAccess(
  contactId: string,
  registrationId: string
): Promise<void> {
  const { data: contact } = await supabase
    .from("contacts")
    .select("*")
    .eq("id", contactId)
    .single();

  if (!contact) throw new Error(`Contact not found: ${contactId}`);

  const email = normalizeEmail(contact.email);
  logger.info("Provisioning Memberstack access", { email, contactId });

  // Idempotency: check if already provisioned
  if (contact.memberstack_id) {
    logger.info("Already provisioned", { email, memberstackId: contact.memberstack_id });
    await supabase
      .from("seminar_registrations")
      .update({ provisioning_status: "provisioned" })
      .eq("id", registrationId);
    return;
  }

  // Double-check Memberstack (in case of race condition)
  const existingMemberId = await findMemberByEmail(email);
  if (existingMemberId) {
    await supabase
      .from("contacts")
      .update({ memberstack_id: existingMemberId })
      .eq("id", contactId);
    await createMapping(contactId, "memberstack", existingMemberId, "contact");
    await supabase
      .from("seminar_registrations")
      .update({ provisioning_status: "provisioned" })
      .eq("id", registrationId);
    return;
  }

  // Create new Memberstack member with Free Plan
  const member = await createMember({
    email,
    customFields: {
      firstName: contact.first_name || "",
      lastName: contact.last_name || "",
      company: contact.company || "",
    },
  });

  // Update contact record
  await supabase
    .from("contacts")
    .update({ memberstack_id: member.id })
    .eq("id", contactId);
  await createMapping(contactId, "memberstack", member.id, "contact");

  // Update registration status
  await supabase
    .from("seminar_registrations")
    .update({ provisioning_status: "provisioned" })
    .eq("id", registrationId);

  // Update Maximiser with Memberstack ID
  if (contact.maximiser_id) {
    await updateMaximiserContact(contact.maximiser_id, {
      memberstackId: member.id,
      memberstackProvisioned: true,
      memberstackProvisionedDate: new Date().toISOString(),
    });
  }

  // Sync to ActiveCampaign
  const acContact = await syncAcContact({
    email,
    firstName: contact.first_name || "",
    lastName: contact.last_name || "",
    phone: contact.phone || undefined,
  });

  await supabase
    .from("contacts")
    .update({ activecampaign_id: acContact.id })
    .eq("id", contactId);
  await createMapping(contactId, "activecampaign", acContact.id, "contact");

  // Get seminar for tag prefix
  const { data: reg } = await supabase
    .from("seminar_registrations")
    .select("seminar_id")
    .eq("id", registrationId)
    .single();

  if (reg) {
    const { data: seminar } = await supabase
      .from("seminars")
      .select("activecampaign_tag_prefix")
      .eq("id", reg.seminar_id)
      .single();

    if (seminar?.activecampaign_tag_prefix) {
      await applySeminarTags(acContact.id, seminar.activecampaign_tag_prefix, "registered");
    }
  }

  await recordAuditEvent({
    event_type: "contact.provisioned",
    entity_type: "contact",
    entity_id: contactId,
    payload: { email, memberstackId: member.id, activecampaignId: acContact.id },
  });

  logger.info("Provisioning complete", { email, memberstackId: member.id });
}
