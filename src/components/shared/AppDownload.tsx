import { useEffect, useState } from "react";
import { useRouterState } from "@tanstack/react-router";
import { Capacitor } from "@capacitor/core";
import {
  GOOGLE_PLAY_TRADEMARK,
  appStoreLink,
  detectDownloadDevice,
  hideDownloads,
  playStoreLink,
  storesFor,
  type DownloadDevice,
} from "@/lib/appDownload";

const FROM_APP_KEY = "kookaflow_from_app";

// Official Google artwork is 646x250 with built-in clear space around a 564x168 badge.
const PLAY_W = 646;
const PLAY_H = 250;
const PLAY_PAD = 41;
const PLAY_BADGE_W = 564;
const PLAY_BADGE_H = 168;
// Official Apple artwork, no built-in clear space.
const APPLE_RATIO = 119.66407 / 40;

/**
 * Who is looking: hidden inside the phone apps (app build, Capacitor, or a
 * page opened from the app with ?from=app); otherwise the visitor's device,
 * known once the page is running in the browser.
 */
export function useAppDownload(): { hidden: boolean; device: DownloadDevice | "unknown" } {
  const fromParam = useRouterState({
    select: (s): string | undefined => {
      const from = (s.location.search as Record<string, unknown>)["from"];
      return typeof from === "string" ? from : undefined;
    },
  });
  const [client, setClient] = useState<{
    device: DownloadDevice | "unknown";
    native: boolean;
    remembered: boolean;
  }>({ device: "unknown", native: false, remembered: false });

  useEffect(() => {
    let remembered = false;
    try {
      if (fromParam === "app") window.sessionStorage.setItem(FROM_APP_KEY, "1");
      remembered = window.sessionStorage.getItem(FROM_APP_KEY) === "1";
    } catch {
      // Storage blocked: the ?from=app marker on the address still applies.
    }
    setClient({
      device: detectDownloadDevice(navigator.userAgent, navigator.maxTouchPoints),
      native: Capacitor.isNativePlatform(),
      remembered,
    });
  }, [fromParam]);

  return {
    hidden: hideDownloads({
      mobileBuild: import.meta.env.VITE_IS_MOBILE_BUILD === true,
      nativePlatform: client.native,
      fromParam,
      rememberedFromApp: client.remembered,
    }),
    device: client.device,
  };
}

function AppStoreBadge({ height }: { height: number }) {
  return (
    <a
      href={appStoreLink()}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Download on the App Store"
      className="block shrink-0"
    >
      <img
        src="/badges/app-store-badge.svg"
        alt="Download on the App Store"
        width={Math.round(height * APPLE_RATIO)}
        height={height}
        style={{ height, width: "auto", maxWidth: "none" }}
      />
    </a>
  );
}

function GooglePlayBadge({ height }: { height: number }) {
  // Scale the untouched artwork so its badge matches the Apple badge height;
  // the link box is the badge itself and the built-in clear space overflows it.
  const scale = height / PLAY_BADGE_H;
  return (
    <a
      href={playStoreLink()}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Get it on Google Play"
      className="relative block shrink-0"
      style={{ height, width: PLAY_BADGE_W * scale }}
    >
      <img
        src="/badges/google-play-badge.png"
        alt="Get it on Google Play"
        width={PLAY_W}
        height={PLAY_H}
        style={{
          position: "absolute",
          top: -PLAY_PAD * scale,
          left: -PLAY_PAD * scale,
          width: PLAY_W * scale,
          height: PLAY_H * scale,
          maxWidth: "none",
        }}
      />
    </a>
  );
}

/**
 * Official store badges, side by side at one height. iPhone/iPad sees only the
 * App Store, Android only Google Play, desktop both plus a "Scan to download"
 * QR code. Renders nothing inside the phone apps.
 */
export function AppDownload({
  height = 48,
  tone = "default",
  className = "",
  trademark = false,
}: {
  height?: number;
  /** "onDark" for text on the brand gradient. */
  tone?: "default" | "onDark";
  className?: string;
  /** Show Google's trademark line under the badges. */
  trademark?: boolean;
}) {
  const { hidden, device } = useAppDownload();
  if (hidden) return null;
  const stores = storesFor(device);
  const showQr = device === "desktop" || device === "unknown";
  const muted = tone === "onDark" ? "text-white/80" : "text-muted-foreground";

  return (
    <div className={`flex flex-col items-center gap-4 ${className}`} data-testid="app-download">
      <div className="flex flex-wrap items-center justify-center gap-x-8 gap-y-5">
        <div className="flex flex-wrap items-center justify-center gap-4">
          {stores.includes("apple") ? <AppStoreBadge height={height} /> : null}
          {stores.includes("google") ? <GooglePlayBadge height={height} /> : null}
        </div>
        {showQr ? (
          // Before the device is known the QR code shows on wide screens only,
          // so phones never flash it.
          <div
            className={`${device === "unknown" ? "hidden md:flex" : "flex"} flex-col items-center gap-1.5`}
          >
            <img
              src="/badges/download-qr.svg"
              alt="QR code to download Kookaflow"
              width={96}
              height={96}
              loading="lazy"
              className="size-24 rounded-lg bg-white p-1"
            />
            <span className={`text-xs font-medium ${muted}`}>Scan to download</span>
          </div>
        ) : null}
      </div>
      {trademark ? <GooglePlayTrademark tone={tone} /> : null}
    </div>
  );
}

/** Google's required attribution; shown wherever the Google Play badge can appear. */
export function GooglePlayTrademark({
  tone = "default",
  className = "",
}: {
  tone?: "default" | "onDark";
  className?: string;
}) {
  const { hidden, device } = useAppDownload();
  if (hidden || !storesFor(device).includes("google")) return null;
  return (
    <p
      className={`text-[11px] ${tone === "onDark" ? "text-white/70" : "text-muted-foreground"} ${className}`}
    >
      {GOOGLE_PLAY_TRADEMARK}
    </p>
  );
}
