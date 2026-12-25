import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  useRouterState,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";

import appCss from "../styles.css?url";
import { PreferencesProvider } from "@/providers/PreferencesProvider";
import { AppNav } from "@/components/layout/AppNav";
import { SyncStatusProvider } from "@/providers/SyncStatusProvider";
import { OneSignalProvider } from "@/providers/OneSignalProvider";
import { SyncBanner } from "@/components/settings/SyncBanner";
import { OfflineBanner } from "@/components/shared/OfflineBanner";
import { SplashScreen } from "@/components/layout/SplashScreen";
import { Toaster } from "@/components/ui/sonner";
import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { APPLE_APP_ID, hideDownloads } from "@/lib/appDownload";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: unknown; reset: () => void }) {
  console.error(error);
  const router = useRouter();

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: ({ match }) => ({
    meta: [
      // iPhone Smart App Banner: website only, never inside the phone apps.
      ...(hideDownloads({
        mobileBuild: import.meta.env.VITE_IS_MOBILE_BUILD === true,
        nativePlatform: false,
        fromParam: (match.search as Record<string, unknown>)["from"],
      })
        ? []
        : [{ name: "apple-itunes-app", content: `app-id=${APPLE_APP_ID}` }]),
      { name: "google-site-verification", content: "bcV_myttg-cEbX2Xffm26CdzaGvQ_xEQ6HLwjATKFpw" },
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { title: "Kookaflow — Find your flow, whatever your hours" },
      { name: "description", content: "Kookaflow helps shift workers plan shifts and balance rest, wellness, family, and social time." },
      { name: "author", content: "Kookaflow" },
      { property: "og:title", content: "Kookaflow — Find your flow, whatever your hours" },
      { property: "og:description", content: "Kookaflow helps shift workers plan shifts and balance rest, wellness, family, and social time." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "twitter:site", content: "@Lovable" },
      { name: "theme-color", content: "#1E2A6E" },
      { name: "twitter:title", content: "Kookaflow — Find your flow, whatever your hours" },
      { name: "twitter:description", content: "Kookaflow helps shift workers plan shifts and balance rest, wellness, family, and social time." },
      { property: "og:image", content: "https://pub-bb2e103a32db4e198524a2e9ed8f35b4.r2.dev/2d43d583-d01a-499d-9b06-bc8d13f6e7fb/id-preview-c3b21344--96b5e46f-e4e7-44bf-8bb8-b8c33dc6b93b.lovable.app-1779550240470.png" },
      { name: "twitter:image", content: "https://pub-bb2e103a32db4e198524a2e9ed8f35b4.r2.dev/2d43d583-d01a-499d-9b06-bc8d13f6e7fb/id-preview-c3b21344--96b5e46f-e4e7-44bf-8bb8-b8c33dc6b93b.lovable.app-1779550240470.png" },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "icon", type: "image/x-icon", href: "/favicon.ico" },
      { rel: "icon", type: "image/png", sizes: "32x32", href: "/favicon-32x32.png" },
      { rel: "icon", type: "image/png", sizes: "512x512", href: "/icon-512.png" },
      { rel: "apple-touch-icon", sizes: "180x180", href: "/apple-touch-icon.png" },
      { rel: "manifest", href: "/manifest.json" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();

  useEffect(() => {
    if (import.meta.env.VITE_IS_MOBILE_BUILD !== true) return;

    let disposed = false;
    let cleanup: (() => void) | undefined;
    void import("@capacitor/core").then(({ Capacitor }) => {
      if (disposed || !Capacitor.isNativePlatform() || Capacitor.getPlatform() !== "ios") return;

      const html = document.documentElement;
      const viewport = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
      const previousViewport = viewport?.content;
      html.classList.add("native-ios");
      if (viewport) {
        viewport.content = "width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover";
      }
      cleanup = () => {
        html.classList.remove("native-ios");
        if (viewport && previousViewport !== undefined) viewport.content = previousViewport;
      };
    });

    return () => {
      disposed = true;
      cleanup?.();
    };
  }, []);

  useEffect(() => {
    let off: (() => void) | undefined;
    let disposed = false;
    void import("@/lib/nativeDeepLinks").then(({ registerNativeDeepLinks }) =>
      registerNativeDeepLinks(queryClient).then((fn) => {
        if (disposed) fn();
        else off = fn;
      }),
    );
    return () => {
      disposed = true;
      off?.();
    };
  }, [queryClient]);

  useEffect(() => {
    let off: (() => void) | undefined;
    void import("@/lib/externalLinks").then(({ installNativeLinkGuard }) => {
      off = installNativeLinkGuard();
    });
    return () => off?.();
  }, []);

  useEffect(() => {
    let off: (() => void) | undefined;
    let disposed = false;
    void import("@/lib/nativeAuthPersistence").then(({ startNativeAuthPersistence }) =>
      startNativeAuthPersistence().then((fn) => {
        if (disposed) fn();
        else off = fn;
      }),
    );
    return () => {
      disposed = true;
      off?.();
    };
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <PreferencesProvider>
        <SyncStatusProvider>
          <OneSignalProvider>
            <SplashScreen />
            <AppLayout />
            <Toaster />
            <AuthListener />
          </OneSignalProvider>
        </SyncStatusProvider>
      </PreferencesProvider>
    </QueryClientProvider>
  );
}

function AuthListener() {
  const router = useRouter();
  const queryClient = useQueryClient();
  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event !== "SIGNED_IN" && event !== "SIGNED_OUT" && event !== "USER_UPDATED") return;
      if (event === "SIGNED_OUT") {
        toast("Your session timed out — please sign in again");
      }
      setTimeout(() => {
        router.invalidate();
        queryClient.invalidateQueries();
      }, 0);
    });
    return () => sub.subscription.unsubscribe();
  }, [router, queryClient]);
  return null;
}

function AppLayout() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const showNav = ["/calendar", "/dashboard", "/shifts", "/settings", "/more"].some((p) =>
    pathname.startsWith(p),
  );

  if (!showNav) return <Outlet />;

  return (
    <div data-app-shell className="flex h-dvh w-full min-w-0 max-w-full flex-col overflow-hidden bg-background pt-[env(safe-area-inset-top)]">
      <OfflineBanner />
      <SyncBanner />
      <AppNav />
      <div data-app-scroll className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-y-contain [-webkit-overflow-scrolling:touch] md:pl-56">
        <div data-app-content className="min-h-full w-full min-w-0 max-w-full pb-[calc(6rem+env(safe-area-inset-bottom))] md:pb-0">
          <Outlet />
        </div>
      </div>
    </div>
  );
}
