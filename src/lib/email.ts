/**
 * Normalize an email address for consistent matching across systems.
 * Lowercases and trims whitespace.
 */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}
