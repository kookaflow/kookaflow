import { Capacitor } from "@capacitor/core";
/**
 * RevenueCat native IAP — Stage 1: SDK configuration + user identity only.
 *
 * Nothing here runs on the web/SSR target: every entry point returns early
 * unless this is the Capacitor build (VITE_IS_MOBILE_BUILD) running in a
 * browser context, and the SDK is loaded with a dynamic import so it never
 * enters the Cloudflare Worker bundle.
 *
 * No purchases, offerings, or entitlement reads yet — subscription state still
 * comes from Stripe → profiles → useSubscription.
 */

/** iOS public (publishable) API key — safe to ship in the client bundle. */
const REVENUECAT_IOS_API_KEY = "appl_OjTSyFGFbiuQIDXhHRjHdajszLN";
/**
 * Android (Google Play) public SDK key — safe to ship in the client bundle.
 * Paste from RevenueCat → Project → API keys → Google Play app (starts "goog_").
 */
const REVENUECAT_ANDROID_API_KEY = "goog_nxQAeFIlOikLZXuFgjnlCnlyZaK";

/** "android" | "ios" | "web" — Capacitor's platform, safe on web/SSR. */
export function nativePlatform(): string {
  return Capacitor.getPlatform();
}

/** User-facing store wording: Google Play on Android, Apple everywhere else. */
export function storeLabels() {
  const android = nativePlatform() === "android";
  return android
    ? {
        account: "Google account",
        store: "Google Play",
        manageError: "Could not open Google Play's subscription settings.",
      }
    : {
        account: "Apple ID",
        store: "The App Store",
        manageError: "Could not open Apple's subscription settings.",
      };
}

export const IS_NATIVE_IAP =
  (import.meta.env.VITE_IS_MOBILE_BUILD as boolean | undefined) === true;

function enabled(): boolean {
  return IS_NATIVE_IAP && typeof window !== "undefined";
}

let configured = false;
let configuring: Promise<boolean> | null = null;

async function loadSdk() {
  return await import("@revenuecat/purchases-capacitor");
}

/**
 * Configure the RevenueCat SDK. Safe to call repeatedly — the real work runs
 * once per app session. Never throws.
 */
export async function configureRevenueCat(): Promise<boolean> {
  if (!enabled()) return false;
  if (configured) return true;
  if (configuring) return configuring;

  configuring = (async () => {
    try {
      const { Purchases, LOG_LEVEL } = await loadSdk();
      await Purchases.setLogLevel({
        level: import.meta.env.DEV ? LOG_LEVEL.DEBUG : LOG_LEVEL.ERROR,
      });
      const android = Capacitor.getPlatform() === "android";
      const apiKey = android ? REVENUECAT_ANDROID_API_KEY : REVENUECAT_IOS_API_KEY;
      if (!apiKey) {
        console.warn("[revenuecat] Android API key is not set");
        return false;
      }
      await Purchases.configure({ apiKey });
      configured = true;
      return true;
    } catch (err) {
      // A RevenueCat failure must never block rendering.
      console.warn("[revenuecat] configure failed", err);
      return false;
    } finally {
      configuring = null;
    }
  })();

  return configuring;
}

/**
 * Tie the RevenueCat app user to the Supabase user id, so entitlements land on
 * the same account the rest of the app keys off.
 */
let identifying: Promise<void> | null = null;
let identifiedUserId: string | null = null;

export async function identifyRevenueCatUser(userId: string): Promise<void> {
  if (!enabled() || !userId) return;
  if (identifiedUserId === userId) return;

  identifying = (async () => {
    try {
      if (!(await configureRevenueCat())) return;
      const { Purchases } = await loadSdk();
      await Purchases.logIn({ appUserID: userId });
      identifiedUserId = userId;
    } catch (err) {
      console.warn("[revenuecat] logIn failed", err);
    }
  })();

  await identifying;
}

/**
 * Wait for any in-flight identification to finish so a purchase can never be
 * attributed to an anonymous RevenueCat user.
 */
export async function awaitRevenueCatIdentity(): Promise<void> {
  if (!enabled()) return;
  try {
    if (identifying) await identifying;
  } catch {
    /* identification already logs its own failures */
  }
}

/** Drop back to an anonymous RevenueCat user on sign-out. */
export async function logOutRevenueCatUser(): Promise<void> {
  if (!enabled() || !configured) return;
  identifiedUserId = null;
  identifying = null;
  try {
    const { Purchases } = await loadSdk();
    await Purchases.logOut();
  } catch (err) {
    console.warn("[revenuecat] logOut failed", err);
  }
}

/** Active RevenueCat entitlements, mapped to the app's tier names. */
export interface RevenueCatEntitlements {
  basic: boolean;
  pro: boolean;
}

export const NO_ENTITLEMENTS: RevenueCatEntitlements = { basic: false, pro: false };

function mapEntitlements(customerInfo: {
  entitlements?: { active?: Record<string, unknown> };
}): RevenueCatEntitlements {
  const active = customerInfo?.entitlements?.active ?? {};
  return { basic: !!active["basic"], pro: !!active["pro"] };
}

/**
 * Read the current entitlements. Returns NO_ENTITLEMENTS on web or on any
 * failure — RevenueCat must never remove access, only add it.
 */
export async function getRevenueCatEntitlements(): Promise<RevenueCatEntitlements> {
  if (!enabled()) return NO_ENTITLEMENTS;
  try {
    if (!(await configureRevenueCat())) return NO_ENTITLEMENTS;
    const { Purchases } = await loadSdk();
    const { customerInfo } = await Purchases.getCustomerInfo();
    return mapEntitlements(customerInfo);
  } catch (err) {
    console.warn("[revenuecat] getCustomerInfo failed", err);
    return NO_ENTITLEMENTS;
  }
}

/**
 * Listen for CustomerInfo changes (e.g. right after a purchase) so gates react
 * without an app restart. Returns an unsubscribe function; no-op on web.
 */
export function onRevenueCatEntitlementsChange(
  callback: (entitlements: RevenueCatEntitlements) => void,
): () => void {
  if (!enabled()) return () => {};

  let detached = false;
  let listenerId: string | null = null;

  void (async () => {
    try {
      if (!(await configureRevenueCat())) return;
      const { Purchases } = await loadSdk();
      const id = await Purchases.addCustomerInfoUpdateListener((info) => {
        if (detached) return;
        try {
          callback(mapEntitlements(info));
        } catch {
          /* a listener error must never break the SDK callback */
        }
      });
      if (detached) {
        void Purchases.removeCustomerInfoUpdateListener({ listenerToRemove: id });
        return;
      }
      listenerId = id;
    } catch (err) {
      console.warn("[revenuecat] listener setup failed", err);
    }
  })();

  return () => {
    detached = true;
    if (!listenerId) return;
    const id = listenerId;
    listenerId = null;
    void (async () => {
      try {
        const { Purchases } = await loadSdk();
        await Purchases.removeCustomerInfoUpdateListener({ listenerToRemove: id });
      } catch {
        /* teardown failures are harmless — `detached` already gates the callback */
      }
    })();
  };
}

/* -------------------------------------------------------------------------
 * Stage 4 — native offerings + purchase flow.
 * Native-only (VITE_IS_MOBILE_BUILD), dynamic import, never throws.
 * ---------------------------------------------------------------------- */

/** App-shaped view of a RevenueCat package for the paywall UI. */
export interface RevenueCatPlan {
  /** RevenueCat package identifier, e.g. "basic_monthly" | "pro_yearly". */
  identifier: string;
  /** Store product id. */
  productId: string;
  /** Store-provided localized price string, e.g. "$4.99". */
  priceString: string;
  /** Store product title (fallback label). */
  title: string;
  /** Human cadence label derived from the package type. */
  periodLabel: string;
  /** Opaque SDK package, passed straight back to purchasePackage. */
  raw: unknown;
}

function periodLabelFor(pkg: { packageType?: string }): string {
  switch (pkg.packageType) {
    case "ANNUAL":
      return "per year";
    case "MONTHLY":
      return "per month";
    case "WEEKLY":
      return "per week";
    case "SIX_MONTH":
      return "per 6 months";
    case "THREE_MONTH":
      return "per 3 months";
    case "TWO_MONTH":
      return "per 2 months";
    case "LIFETIME":
      return "one-time";
    default:
      return "";
  }
}

/**
 * Packages of the current RevenueCat offering, ordered for display.
 * Returns [] on web or on any failure — the paywall then shows its
 * "purchases unavailable" state (never a Stripe fallback on native).
 */
/** Display order of native packages; anything else in the offering is ignored. */
export const NATIVE_PACKAGE_ORDER = ["pro_monthly", "pro_yearly", "lifetime", "basic_monthly"];

type RevenueCatPackageLike = {
  identifier?: string;
  packageType?: string;
  product?: { identifier?: string; priceString?: string; title?: string } | null;
};

/**
 * Keep only known packages with a real product and store price, in display
 * order. Works for any subset (e.g. after basic_monthly is retired).
 */
export function selectNativePlans(packages: RevenueCatPackageLike[] | null | undefined): RevenueCatPlan[] {
  return (packages ?? [])
    .filter(
      (pkg) =>
        !!pkg &&
        typeof pkg.identifier === "string" &&
        NATIVE_PACKAGE_ORDER.includes(pkg.identifier) &&
        !!pkg.product?.identifier &&
        !!pkg.product?.priceString,
    )
    .map((pkg) => ({
      identifier: pkg.identifier as string,
      productId: pkg.product!.identifier as string,
      priceString: pkg.product!.priceString as string,
      title: pkg.product?.title || (pkg.identifier as string),
      periodLabel: periodLabelFor(pkg as { packageType?: string }),
      raw: pkg,
    }))
    .sort((a, b) => NATIVE_PACKAGE_ORDER.indexOf(a.identifier) - NATIVE_PACKAGE_ORDER.indexOf(b.identifier));
}

export async function getRevenueCatPlans(): Promise<RevenueCatPlan[]> {
  if (!enabled()) return [];
  try {
    if (!(await configureRevenueCat())) return [];
    const { Purchases } = await loadSdk();
    const offerings = await Purchases.getOfferings();
    const packages = offerings?.current?.availablePackages ?? [];
    return selectNativePlans(packages as RevenueCatPackageLike[]);
  } catch (err) {
    console.warn("[revenuecat] getOfferings failed", err);
    return [];
  }
}

export type RevenueCatPurchaseResult =
  | { status: "purchased"; entitlements: RevenueCatEntitlements }
  | { status: "cancelled" }
  | { status: "error"; message: string };

function isUserCancelled(err: unknown): boolean {
  const e = err as { code?: unknown; userCancelled?: unknown; message?: unknown } | null;
  if (!e) return false;
  if (e.userCancelled === true) return true;
  if (e.code === "1" || e.code === 1) return true; // PURCHASE_CANCELLED_ERROR
  const code = typeof e.code === "string" ? e.code : "";
  if (code.toUpperCase().includes("CANCEL")) return true;
  return typeof e.message === "string" && /cancel/i.test(e.message);
}

/** Run the native purchase flow for a package returned by getRevenueCatPlans. */
export async function purchaseRevenueCatPlan(
  plan: RevenueCatPlan,
): Promise<RevenueCatPurchaseResult> {
  if (!enabled()) return { status: "error", message: "Purchases are unavailable." };
  try {
    if (!(await configureRevenueCat())) {
      return { status: "error", message: "Purchases are unavailable." };
    }
    // Never buy while the RevenueCat user is still anonymous.
    await awaitRevenueCatIdentity();
    const { Purchases } = await loadSdk();
    const { withAppLockSuspended } = await import("@/lib/appLock");
    const res = await withAppLockSuspended("purchase", () =>
      Purchases.purchasePackage({
        aPackage: plan.raw as Parameters<typeof Purchases.purchasePackage>[0]["aPackage"],
      }),
    );
    return { status: "purchased", entitlements: mapEntitlements(res.customerInfo) };
  } catch (err) {
    if (isUserCancelled(err)) return { status: "cancelled" };
    console.warn("[revenuecat] purchasePackage failed", err);
    const message =
      (err as { message?: string } | null)?.message ??
      "Purchase could not be completed. Please try again.";
    return { status: "error", message };
  }
}

/* -------------------------------------------------------------------------
 * Tier key → RevenueCat package identifier / store product id.
 * Resolution is always by identifier (product id is a fallback only) — never
 * by array position, and a package is never synthesised.
 * ---------------------------------------------------------------------- */

/** Pricing-page tier keys (same keys the web/Stripe flow uses). */
export type NativeTierKey = "basic" | "pro_monthly" | "pro_yearly" | "lifetime";

export interface NativePackageMapping {
  /** RevenueCat package identifier inside the current offering. */
  packageIdentifier: string;
  /** Expected App Store / Play product id — fallback match only. */
  productId: string;
  /** Entitlement this tier must grant once purchased. */
  entitlement: keyof RevenueCatEntitlements;
}

export const NATIVE_PACKAGE_MAP: Record<NativeTierKey, NativePackageMapping> = {
  basic: {
    packageIdentifier: "basic_monthly",
    productId: "com.kookaflow.app.basic.monthly",
    entitlement: "basic",
  },
  pro_monthly: {
    packageIdentifier: "pro_monthly",
    productId: "com.kookaflow.app.pro.monthly",
    entitlement: "pro",
  },
  pro_yearly: {
    packageIdentifier: "pro_yearly",
    productId: "com.kookaflow.app.pro.yearly",
    entitlement: "pro",
  },
  lifetime: {
    packageIdentifier: "lifetime",
    productId: "com.kookaflow.app.lifetime",
    entitlement: "pro",
  },
};

/**
 * Resolve the RevenueCat package for a pricing-page tier.
 * Returns the plan object produced by getRevenueCatPlans(), which still carries
 * the original SDK package in `raw`. Returns null when the current offering
 * does not contain a matching package.
 */
export async function findRevenueCatPlan(
  tierKey: NativeTierKey,
): Promise<RevenueCatPlan | null> {
  if (!enabled()) return null;
  const mapping = NATIVE_PACKAGE_MAP[tierKey];
  if (!mapping) return null;

  const plans = await getRevenueCatPlans();
  if (plans.length === 0) return null;

  const byIdentifier = plans.find((p) => p.identifier === mapping.packageIdentifier);
  if (byIdentifier) return byIdentifier;

  // Fallback only: the package was renamed but still points at the right product.
  const byProduct = plans.find((p) => p.productId === mapping.productId);
  return byProduct ?? null;
}

/**
 * Invalidate the cached CustomerInfo (where the SDK supports it) and re-read
 * entitlements. Used right after a purchase or restore.
 */
export async function refreshRevenueCatEntitlements(): Promise<RevenueCatEntitlements> {
  if (!enabled()) return NO_ENTITLEMENTS;
  try {
    if (!(await configureRevenueCat())) return NO_ENTITLEMENTS;
    const { Purchases } = await loadSdk();
    if (typeof Purchases.invalidateCustomerInfoCache === "function") {
      await Purchases.invalidateCustomerInfoCache();
    }
  } catch (err) {
    // A cache-invalidation failure must not stop the entitlement read.
    console.warn("[revenuecat] invalidateCustomerInfoCache failed", err);
  }
  return getRevenueCatEntitlements();
}

/** Restore previous purchases (Apple requires a visible restore action). */
export async function restoreRevenueCatPurchases(): Promise<
  { ok: true; entitlements: RevenueCatEntitlements } | { ok: false; message: string }
> {
  if (!enabled()) return { ok: false, message: "Purchases are unavailable." };
  try {
    if (!(await configureRevenueCat())) {
      return { ok: false, message: "Purchases are unavailable." };
    }
    const { Purchases } = await loadSdk();
    const { withAppLockSuspended } = await import("@/lib/appLock");
    const { customerInfo } = await withAppLockSuspended("restore", () => Purchases.restorePurchases());
    return { ok: true, entitlements: mapEntitlements(customerInfo) };
  } catch (err) {
    console.warn("[revenuecat] restorePurchases failed", err);
    return {
      ok: false,
      message:
        (err as { message?: string } | null)?.message ??
        "Could not restore purchases. Please try again.",
    };
  }
}

/* -------------------------------------------------------------------------
 * Native subscription details (for the account screen's Manage Subscription).
 * ---------------------------------------------------------------------- */

export interface NativeSubscriptionInfo {
  /** Active entitlement, pro wins when both are active. */
  entitlement: "pro" | "basic";
  /** Store that unlocked it: APP_STORE, STRIPE, PROMOTIONAL, … */
  store: string;
  productId: string;
  /** "monthly" | "yearly" | "lifetime" | "" */
  periodLabel: string;
  expirationDate: Date | null;
  willRenew: boolean;
  isLifetime: boolean;
  managementURL: string | null;
}

function cadenceFor(productId: string): string {
  const map = NATIVE_PACKAGE_MAP;
  if (productId === map.lifetime.productId) return "lifetime";
  if (productId === map.pro_yearly.productId) return "yearly";
  if (productId === map.pro_monthly.productId || productId === map.basic.productId) {
    return "monthly";
  }
  if (/year|annual/i.test(productId)) return "yearly";
  if (/month/i.test(productId)) return "monthly";
  if (/lifetime/i.test(productId)) return "lifetime";
  return "";
}

/**
 * Read the active entitlement's store/renewal detail plus Apple's management
 * URL. Returns null on web, when nothing is active, or on any failure.
 */
export async function getRevenueCatSubscriptionInfo(): Promise<NativeSubscriptionInfo | null> {
  if (!enabled()) return null;
  try {
    if (!(await configureRevenueCat())) return null;
    const { Purchases } = await loadSdk();
    const { customerInfo } = await Purchases.getCustomerInfo();
    const active = (customerInfo?.entitlements?.active ?? {}) as Record<
      string,
      {
        store?: string;
        productIdentifier?: string;
        expirationDateMillis?: number | null;
        willRenew?: boolean;
      }
    >;
    const key = active["pro"] ? "pro" : active["basic"] ? "basic" : null;
    if (!key) return null;
    const ent = active[key]!;
    const productId = ent.productIdentifier ?? "";
    const periodLabel = cadenceFor(productId);
    const expirationDate = ent.expirationDateMillis
      ? new Date(ent.expirationDateMillis)
      : null;
    return {
      entitlement: key,
      store: ent.store ?? "UNKNOWN_STORE",
      productId,
      periodLabel,
      expirationDate,
      willRenew: ent.willRenew === true,
      isLifetime: periodLabel === "lifetime" || expirationDate === null,
      managementURL: (customerInfo as { managementURL?: string | null })?.managementURL ?? null,
    };
  } catch (err) {
    console.warn("[revenuecat] subscription info failed", err);
    return null;
  }
}

/**
 * Open the store's subscription management: StoreKit sheet on iOS, Google
 * Play's subscriptions page on Android.
 */
export async function openNativeSubscriptionManagement(
  managementURL?: string | null,
  productId?: string | null,
): Promise<boolean> {
  if (!enabled()) return false;
  if (Capacitor.getPlatform() === "android") {
    try {
      const sku = (productId ?? "").split(":")[0];
      const url = sku
        ? `https://play.google.com/store/account/subscriptions?sku=${encodeURIComponent(sku)}&package=com.kookaflow.app`
        : managementURL || "https://play.google.com/store/account/subscriptions";
      const { Browser } = await import("@capacitor/browser");
      await Browser.open({ url });
      return true;
    } catch (err) {
      console.warn("[revenuecat] Play subscription management failed", err);
      return false;
    }
  }
  try {
    const { registerPlugin } = await import("@capacitor/core");
    const plugin = registerPlugin<{
      showManageSubscriptions(): Promise<void>;
    }>("KookaflowSubscriptionManagement");
    await plugin.showManageSubscriptions();
    return true;
  } catch (err) {
    console.warn("[revenuecat] native subscription management failed", err);
    return false;
  }
}
