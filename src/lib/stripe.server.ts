import Stripe from "stripe";

/**
 * Stripe client configured for the Cloudflare Workers / edge runtime.
 * Uses the fetch-based HTTP client and async crypto for webhook verification.
 */
export function getStripe(): Stripe {
  const key = process.env.STRIPE_LIVE_API_KEY || process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("STRIPE_LIVE_API_KEY is not configured");
  return new Stripe(key, {
    apiVersion: "2026-04-22.dahlia",
    httpClient: Stripe.createFetchHttpClient(),
  });
}

export type PlanKey = "basic" | "pro_monthly" | "pro_yearly" | "lifetime";

export interface PlanConfig {
  priceId: string;
  mode: "payment" | "subscription";
  /** subscription_tier value to write on success */
  tier: "basic" | "pro" | "lifetime";
}

export function getPlanConfig(plan: PlanKey): PlanConfig {
  switch (plan) {
    case "basic":
      return { priceId: requireEnv("STRIPE_BASIC_MONTHLY_PRICE_ID"), mode: "subscription", tier: "basic" };
    case "pro_monthly":
      return { priceId: requireEnv("STRIPE_PRO_MONTHLY_PRICE_ID"), mode: "subscription", tier: "pro" };
    case "pro_yearly":
      return { priceId: requireEnv("STRIPE_PRO_YEARLY_PRICE_ID"), mode: "subscription", tier: "pro" };
    case "lifetime":
      return { priceId: requireEnv("STRIPE_PRO_LIFETIME_PRICE_ID"), mode: "payment", tier: "lifetime" };
  }
}

/** Resolve which plan a Stripe price_id maps to (used in webhook). */
export function planForPriceId(priceId: string): PlanConfig | null {
  const map: Array<[string | undefined, PlanKey]> = [
    [process.env.STRIPE_BASIC_MONTHLY_PRICE_ID, "basic"],
    [process.env.STRIPE_PRO_MONTHLY_PRICE_ID, "pro_monthly"],
    [process.env.STRIPE_PRO_YEARLY_PRICE_ID, "pro_yearly"],
    [process.env.STRIPE_PRO_LIFETIME_PRICE_ID, "lifetime"],
  ];
  for (const [id, key] of map) {
    if (id && id === priceId) return getPlanConfig(key);
  }
  return null;
}

function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not configured`);
  return v;
}
/** Stripe statuses that can still charge the customer. */
const LIVE_STATUSES = new Set(["active", "trialing", "past_due", "unpaid", "incomplete"]);

/**
 * Cancel every chargeable subscription on a customer except `keepId`.
 * Guarantees one paid subscription per user. Failures are logged per subscription.
 */
export async function cancelOtherSubscriptions(
  stripe: Stripe,
  customerId: string,
  keepId: string | null,
): Promise<string[]> {
  const cancelled: string[] = [];
  const list = await stripe.subscriptions.list({ customer: customerId, status: "all", limit: 100 });
  for (const sub of list.data) {
    if (sub.id === keepId || !LIVE_STATUSES.has(sub.status)) continue;
    try {
      await stripe.subscriptions.cancel(sub.id, { prorate: false });
      cancelled.push(sub.id);
      console.log("[stripe] cancelled previous subscription", sub.id, "customer", customerId);
    } catch (err) {
      console.error("[stripe] failed to cancel previous subscription", sub.id, err);
    }
  }
  return cancelled;
}

/** Lifetime owners can't buy recurring plans. */
export function isPlanBlocked(currentTier: string | null | undefined, plan: PlanKey): boolean {
  return currentTier === "lifetime" && plan !== "lifetime";
}

/**
 * Whether a subscription webhook event may change the profile's tier.
 * Never touches Lifetime accounts, and ignores events for a subscription
 * that isn't the one currently on file (e.g. an old plan being cancelled).
 */
export function shouldApplySubscriptionEvent(
  profile: { subscription_tier: string | null; stripe_subscription_id: string | null },
  subId: string,
  kind: "created" | "updated" | "deleted",
): boolean {
  if (profile.subscription_tier === "lifetime") return false;
  if (kind === "created") return true;
  return !profile.stripe_subscription_id || profile.stripe_subscription_id === subId;
}
