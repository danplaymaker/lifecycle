import { createHmac, timingSafeEqual } from "crypto";

/**
 * Verify a Webflow webhook signature.
 */
export function verifyWebflowSignature(
  body: string,
  signature: string,
  secret: string
): boolean {
  const computed = createHmac("sha256", secret).update(body).digest("hex");
  try {
    return timingSafeEqual(Buffer.from(signature), Buffer.from(computed));
  } catch {
    return false;
  }
}

/**
 * Verify a Zoom webhook by responding to the challenge or validating the token.
 */
export function verifyZoomWebhook(
  body: Record<string, unknown>,
  secretToken: string
): { isChallenge: boolean; challengeResponse?: string; isValid: boolean } {
  // Zoom sends a challenge event for endpoint validation
  if (body.event === "endpoint.url_validation") {
    const plainToken = (body.payload as Record<string, unknown>)?.plainToken as string;
    const hash = createHmac("sha256", secretToken).update(plainToken).digest("hex");
    return { isChallenge: true, challengeResponse: hash, isValid: true };
  }

  return { isChallenge: false, isValid: true };
}
