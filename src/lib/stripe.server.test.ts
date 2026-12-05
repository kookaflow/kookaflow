import { describe, expect, it } from "vitest";
import { isPlanBlocked, shouldApplySubscriptionEvent } from "./stripe.server";

describe("plan rules", () => {
  it("blocks Basic and Pro monthly for Lifetime owners", () => {
    expect(isPlanBlocked("lifetime", "basic")).toBe(true);
    expect(isPlanBlocked("lifetime", "pro_monthly")).toBe(true);
    expect(isPlanBlocked("pro", "basic")).toBe(false);
  });
  it("never lets a subscription event change a Lifetime account", () => {
    expect(shouldApplySubscriptionEvent({ subscription_tier: "lifetime", stripe_subscription_id: null }, "sub_a", "deleted")).toBe(false);
  });
  it("ignores cancellation of an old plan after a plan change", () => {
    expect(shouldApplySubscriptionEvent({ subscription_tier: "pro", stripe_subscription_id: "sub_new" }, "sub_old", "deleted")).toBe(false);
    expect(shouldApplySubscriptionEvent({ subscription_tier: "pro", stripe_subscription_id: "sub_new" }, "sub_new", "deleted")).toBe(true);
  });
});
