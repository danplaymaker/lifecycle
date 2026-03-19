import { describe, it, expect } from "vitest";
import { createHmac } from "crypto";
import { verifyWebflowSignature, verifyZoomWebhook } from "../lib/webhook-verify";

describe("verifyWebflowSignature", () => {
  const secret = "test-secret";

  it("accepts valid signature", () => {
    const body = '{"test":true}';
    const sig = createHmac("sha256", secret).update(body).digest("hex");
    expect(verifyWebflowSignature(body, sig, secret)).toBe(true);
  });

  it("rejects invalid signature", () => {
    expect(verifyWebflowSignature("body", "invalid", secret)).toBe(false);
  });
});

describe("verifyZoomWebhook", () => {
  it("handles challenge event", () => {
    const body = {
      event: "endpoint.url_validation",
      payload: { plainToken: "abc123" },
    };

    const result = verifyZoomWebhook(body, "secret");
    expect(result.isChallenge).toBe(true);
    expect(result.challengeResponse).toBeTruthy();
  });

  it("passes through non-challenge events", () => {
    const body = { event: "webinar.registration_created", payload: {} };
    const result = verifyZoomWebhook(body, "secret");
    expect(result.isChallenge).toBe(false);
    expect(result.isValid).toBe(true);
  });
});
