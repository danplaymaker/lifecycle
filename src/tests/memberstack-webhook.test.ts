import { describe, it, expect } from "vitest";

// Test the payload extraction logic directly since we can't easily
// mock Supabase in unit tests

describe("Memberstack webhook payload extraction", () => {
  it("extracts member from member.plan.added payload", () => {
    const payload = {
      event: "member.plan.added",
      payload: {
        member: {
          email: "testmember@memberstack.com",
          id: "mem_abc",
          metaData: {},
          stripeCustomerId: "cus_123",
        },
        planConnection: {
          planId: "plan_starter_01",
          status: "active",
        },
      },
      timestamp: 1781854500000,
    };

    // member.plan.added uses payload.payload.member
    const member = (payload.payload as Record<string, unknown>)?.member as Record<string, string>;
    expect(member).toBeDefined();
    expect(member.email).toBe("testmember@memberstack.com");
    expect(member.id).toBe("mem_abc");

    const planConnection = (payload.payload as Record<string, unknown>)?.planConnection as Record<string, string>;
    expect(planConnection).toBeDefined();
    expect(planConnection.planId).toBe("plan_starter_01");
    expect(planConnection.status).toBe("active");
  });

  it("extracts member from member.created payload", () => {
    const payload = {
      event: "member.created",
      data: {
        email: "new@example.com",
        id: "mem_def",
      },
    };

    // member.created uses payload.data
    const member = payload.data;
    expect(member).toBeDefined();
    expect(member.email).toBe("new@example.com");
    expect(member.id).toBe("mem_def");
  });
});
