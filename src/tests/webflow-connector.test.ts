import { describe, it, expect } from "vitest";
import { parseWebflowEvent } from "../connectors/webflow/client";

describe("parseWebflowEvent", () => {
  it("parses a Webflow CMS item into a normalized seminar", () => {
    const item = {
      id: "wf-123",
      fieldData: {
        name: "Business Growth Seminar",
        "start-date": "2025-03-15T10:00:00Z",
        "end-date": "2025-03-15T12:00:00Z",
        description: "A seminar about growth",
      },
    };

    const result = parseWebflowEvent(item);

    expect(result).toEqual({
      title: "Business Growth Seminar",
      start_time: "2025-03-15T10:00:00Z",
      end_time: "2025-03-15T12:00:00Z",
      description: "A seminar about growth",
      webflow_id: "wf-123",
    });
  });

  it("handles items without fieldData wrapper", () => {
    const item = {
      _id: "wf-456",
      title: "Leadership Workshop",
      "start-time": "2025-04-01T09:00:00Z",
      "end-time": "2025-04-01T11:00:00Z",
    };

    const result = parseWebflowEvent(item);
    expect(result.title).toBe("Leadership Workshop");
    expect(result.webflow_id).toBe("wf-456");
  });
});
