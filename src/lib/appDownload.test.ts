import { describe, expect, it } from "vitest";
import {
  appStoreLink,
  detectDownloadDevice,
  hideDownloads,
  playStoreLink,
  storeRedirectFor,
  storesFor,
} from "./appDownload";

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const IPAD_OLD =
  "Mozilla/5.0 (iPad; CPU OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1";
const MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15";
const ANDROID =
  "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
const WINDOWS =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

describe("device detection", () => {
  it("iPhone and iPad see only the App Store", () => {
    expect(storesFor(detectDownloadDevice(IPHONE, 5))).toEqual(["apple"]);
    expect(storesFor(detectDownloadDevice(IPAD_OLD, 5))).toEqual(["apple"]);
  });
  it("an iPad that reports itself as a Mac still counts as iPad", () => {
    expect(detectDownloadDevice(MAC, 5)).toBe("ios");
  });
  it("Android sees only Google Play", () => {
    expect(storesFor(detectDownloadDevice(ANDROID, 5))).toEqual(["google"]);
  });
  it("desktop sees both stores", () => {
    expect(detectDownloadDevice(MAC, 0)).toBe("desktop");
    expect(storesFor(detectDownloadDevice(WINDOWS))).toEqual(["apple", "google"]);
    expect(storesFor("unknown")).toEqual(["apple", "google"]);
  });
});

describe("store links", () => {
  it("App Store link carries ct=website", () => {
    const url = new URL(appStoreLink());
    expect(url.origin + url.pathname).toBe("https://apps.apple.com/app/id6791698037");
    expect(url.searchParams.get("ct")).toBe("website");
  });
  it("Google Play link carries the website referrer", () => {
    expect(playStoreLink()).toBe(
      "https://play.google.com/store/apps/details?id=com.kookaflow.app&referrer=utm_source%3Dwebsite",
    );
  });
  it("/download sends phones to their store and keeps desktop on the page", () => {
    expect(storeRedirectFor("ios")).toBe(appStoreLink());
    expect(storeRedirectFor("android")).toBe(playStoreLink());
    expect(storeRedirectFor("desktop")).toBeNull();
  });
});

describe("hidden inside the phone apps", () => {
  const web = { mobileBuild: false, nativePlatform: false, fromParam: undefined };
  it("shows on the website", () => {
    expect(hideDownloads(web)).toBe(false);
  });
  it("hides in the app build, in Capacitor and with ?from=app", () => {
    expect(hideDownloads({ ...web, mobileBuild: true })).toBe(true);
    expect(hideDownloads({ ...web, nativePlatform: true })).toBe(true);
    expect(hideDownloads({ ...web, fromParam: "app" })).toBe(true);
    expect(hideDownloads({ ...web, rememberedFromApp: true })).toBe(true);
  });
});
