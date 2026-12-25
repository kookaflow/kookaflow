import { useEffect } from "react";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import logo from "@/assets/kookaflow-logo.png";
import { AppDownload } from "@/components/shared/AppDownload";
import { detectDownloadDevice, storeRedirectFor } from "@/lib/appDownload";
import { readVisitorDevice } from "@/lib/requestUserAgent";

export const Route = createFileRoute("/download")({
  head: () => ({
    meta: [
      { title: "Download Kookaflow — iPhone, iPad and Android" },
      {
        name: "description",
        content:
          "Get the Kookaflow shift calendar on the App Store or Google Play. Plan your shifts and keep your life in balance from your phone.",
      },
      { property: "og:title", content: "Download Kookaflow" },
      {
        property: "og:description",
        content: "Get the Kookaflow shift calendar on the App Store or Google Play.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  beforeLoad: () => {
    // Phones go straight to their store; desktop stays on this page.
    const { userAgent, maxTouchPoints } = readVisitorDevice();
    const href = storeRedirectFor(detectDownloadDevice(userAgent, maxTouchPoints));
    if (href) throw redirect({ href });
  },
  component: DownloadPage,
});

function DownloadPage() {
  // iPads that report themselves as a Mac are only recognisable in the browser.
  useEffect(() => {
    const href = storeRedirectFor(
      detectDownloadDevice(navigator.userAgent, navigator.maxTouchPoints),
    );
    if (href) window.location.replace(href);
  }, []);

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-background px-6 py-16 text-center text-foreground">
      <Link to="/">
        <img
          src={logo}
          alt="Kookaflow"
          className="h-24 w-auto overflow-hidden rounded-[22%] object-contain"
        />
      </Link>
      <h1 className="mt-6 text-3xl font-bold tracking-tight sm:text-4xl">Get Kookaflow</h1>
      <p className="mt-3 max-w-md text-base text-muted-foreground">
        The shift calendar that cares about your whole life. Available for iPhone, iPad and
        Android.
      </p>
      <AppDownload className="mt-8" height={56} trademark />
    </main>
  );
}
