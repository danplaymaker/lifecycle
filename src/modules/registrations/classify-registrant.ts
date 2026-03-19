import { supabase } from "../../db/client";
import { findContactByEmail as findInMaximiser, createContact as createInMaximiser, assignBdmByPostcode } from "../../connectors/maximiser/client";
import { findMemberByEmail as findInMemberstack } from "../../connectors/memberstack/client";
import { normalizeEmail } from "../../lib/email";
import { createMapping } from "../../lib/idempotency";
import { recordAuditEvent } from "../../lib/audit";
import { logger } from "../../lib/logger";
import type { ContactClassification } from "../../types";

/**
 * Classify a contact as member, non-member, or unknown.
 * Unknown contacts are auto-created in Maximiser.
 */
export async function classifyRegistrant(contactId: string): Promise<ContactClassification> {
  const { data: contact } = await supabase
    .from("contacts")
    .select("*")
    .eq("id", contactId)
    .single();

  if (!contact) throw new Error(`Contact not found: ${contactId}`);

  const email = normalizeEmail(contact.email);
  logger.info("Classifying registrant", { email, contactId });

  // Check Maximiser
  let maximiserId = contact.maximiser_id;
  if (!maximiserId) {
    const maxContact = await findInMaximiser(email);
    if (maxContact) {
      maximiserId = maxContact.id;
      await supabase
        .from("contacts")
        .update({ maximiser_id: maximiserId })
        .eq("id", contactId);
      await createMapping(contactId, "maximiser", maximiserId, "contact");
    }
  }

  // Check Memberstack
  let memberstackId = contact.memberstack_id;
  if (!memberstackId) {
    memberstackId = await findInMemberstack(email);
    if (memberstackId) {
      await supabase
        .from("contacts")
        .update({ memberstack_id: memberstackId, lifecycle_member: true })
        .eq("id", contactId);
      await createMapping(contactId, "memberstack", memberstackId, "contact");
    }
  }

  let classification: ContactClassification;

  if (maximiserId && memberstackId) {
    // Exists in both = Member
    classification = "member";
    await supabase.from("contacts").update({ lifecycle_member: true }).eq("id", contactId);
  } else if (maximiserId && !memberstackId) {
    // Exists in Maximiser only = Non-member
    classification = "non-member";
  } else {
    // Not in Maximiser = Unknown → auto-create
    classification = "unknown";
    const newMaxContact = await createInMaximiser({
      email,
      firstName: contact.first_name || "",
      lastName: contact.last_name || "",
      company: contact.company || undefined,
      postcode: contact.postcode || undefined,
      phone: contact.phone || undefined,
    });

    maximiserId = newMaxContact.id;
    await supabase
      .from("contacts")
      .update({ maximiser_id: maximiserId })
      .eq("id", contactId);
    await createMapping(contactId, "maximiser", maximiserId, "contact");

    // Assign BDM by postcode
    if (contact.postcode) {
      await assignBdmByPostcode(maximiserId, contact.postcode);
    }
  }

  await recordAuditEvent({
    event_type: "contact.classified",
    entity_type: "contact",
    entity_id: contactId,
    payload: { email, classification, maximiserId, memberstackId },
  });

  logger.info("Classification complete", { contactId, classification });
  return classification;
}
