/**
 * Website "get the app" rules: which store badges a visitor sees and the
 * tracked store links. Pure so the rules can be tested without a browser.
 */
export const APPLE_APP_ID = "6791698037";
export const ANDROID_PACKAGE = "com.kookaflow.app";
/** Page the QR code and shared links point at; it forwards phones to their store. */
export const DOWNLOAD_PAGE_URL = "https://kookaflow.com/download";
/** Campaign name both stores report installs under. */
export const WEBSITE_CAMPAIGN = "website";
/**
 * App Store Connect provider ID. Apple only attributes `ct` campaigns when the
 * link also carries `pt`; leave empty until the ID is known.
 */
export const APPLE_PROVIDER_ID = "";
/** Switch to false to hide the Google Play badge everywhere on the website. */
export const SHOW_GOOGLE_PLAY_BUTTON = true;
export const GOOGLE_PLAY_TRADEMARK =
  "Google Play and the Google Play logo are trademarks of Google LLC.";

export type DownloadDevice = "ios" | "android" | "desktop";
export type Store = "apple" | "google";

export function appStoreLink(): string {
  const pt = APPLE_PROVIDER_ID ? `pt=${APPLE_PROVIDER_ID}&` : "";
  return `https://apps.apple.com/app/id${APPLE_APP_ID}?${pt}ct=${WEBSITE_CAMPAIGN}`;
}

export function playStoreLink(): string {
  return `https://play.google.com/store/apps/details?id=${ANDROID_PACKAGE}&referrer=utm_source%3D${WEBSITE_CAMPAIGN}`;
}

/**
 * iPadOS Safari reports itself as a Mac, so a "Macintosh" with a touch screen
 * counts as iOS. Pass maxTouchPoints 0 when it is unknown (on the server).
 */
export function detectDownloadDevice(userAgent: string, maxTouchPoints = 0): DownloadDevice {
  if (/android/i.test(userAgent)) return "android";
  if (/iPhone|iPad|iPod/i.test(userAgent)) return "ios";
  if (/Macintosh/i.test(userAgent) && maxTouchPoints > 1) return "ios";
  return "desktop";
}

/** Stores to show. An unknown device (before the page knows) is treated as desktop. */
export function storesFor(device: DownloadDevice | "unknown"): Store[] {
  const all: Store[] = SHOW_GOOGLE_PLAY_BUTTON ? ["apple", "google"] : ["apple"];
  if (device === "ios") return ["apple"];
  if (device === "android") return all.filter((s) => s === "google");
  return all;
}

/** Store a phone should be sent to from /download; null means show the page. */
export function storeRedirectFor(device: DownloadDevice): string | null {
  if (device === "ios") return appStoreLink();
  if (device === "android" && SHOW_GOOGLE_PLAY_BUTTON) return playStoreLink();
  return null;
}

/** Badges, QR code and the Safari app banner never show inside the phone apps. */
export function hideDownloads(opts: {
  mobileBuild: boolean;
  nativePlatform: boolean;
  fromParam: unknown;
  rememberedFromApp?: boolean;
}): boolean {
  return (
    opts.mobileBuild ||
    opts.nativePlatform ||
    opts.fromParam === "app" ||
    opts.rememberedFromApp === true
  );
}
