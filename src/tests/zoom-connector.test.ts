import { describe, it, expect } from "vitest";
import { parseZoomRegistrant, extractWebinarId } from "../connectors/zoom/client";

describe("parseZoomRegistrant", () => {
  it("parses a Zoom webhook registrant payload", () => {
    const payload = {
      object: {
        registrant: {
          id: "reg-123",
          email: "jane@example.com",
          first_name: "Jane",
          last_name: "Doe",
          org: "Acme Corp",
          phone: "0412345678",
        },
      },
    };

    const result = parseZoomRegistrant(payload);

    expect(result).toEqual({
      email: "jane@example.com",
      first_name: "Jane",
      last_name: "Doe",
      company: "Acme Corp",
      phone: "0412345678",
      zoom_registrant_id: "reg-123",
    });
  });
});

describe("extractWebinarId", () => {
  it("extracts webinar ID from payload", () => {
    expect(extractWebinarId({ object: { id: "12345" } })).toBe("12345");
  });
});
