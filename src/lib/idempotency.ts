import { supabase } from "../db/client";
import type { ExternalSystem } from "../types";

/**
 * Check if an external entity has already been mapped to an internal entity.
 * Returns the internal ID if a mapping exists, null otherwise.
 */
export async function findExistingMapping(
  externalSystem: ExternalSystem,
  externalId: string,
  entityType: "seminar" | "contact" | "registration"
): Promise<string | null> {
  const { data } = await supabase
    .from("system_mappings")
    .select("internal_id")
    .eq("external_system", externalSystem)
    .eq("external_id", externalId)
    .eq("entity_type", entityType)
    .maybeSingle();

  return data?.internal_id ?? null;
}

/**
 * Create a system mapping between an internal entity and an external entity.
 * Uses ON CONFLICT to ensure idempotency.
 */
export async function createMapping(
  internalId: string,
  externalSystem: ExternalSystem,
  externalId: string,
  entityType: "seminar" | "contact" | "registration"
): Promise<void> {
  await supabase.from("system_mappings").upsert(
    {
      internal_id: internalId,
      external_system: externalSystem,
      external_id: externalId,
      entity_type: entityType,
    },
    { onConflict: "external_system,external_id,entity_type" }
  );
}
