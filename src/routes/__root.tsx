import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  HeadContent,
  Scripts,
  useRouterState,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, useSyncExternalStore, type ReactNode } from "react";
import { pms } from "@/lib/pms-client";
import { Capacitor } from "@capacitor/core";

import appCss from "../styles.css?url";

import { SiteHeader } from "@/components/plix/site-header";
import { SiteFooter } from "@/components/plix/site-footer";
import { PmsAppHandoffBanner } from "@/components/pms/pms-app-handoff";
import { CallbackSheet, GuestPhonePrompt } from "@/components/plix/guest-followups";
import { LeadCaptureGate } from "@/components/plix/lead-capture-gate";
import { Toaster } from "@/components/ui/sonner";
import { BrandSplashScreen } from "@/components/plix/brand-splash-screen";
import { CookieNotice } from "@/components/plix/cookie-notice";
import { SpeedInsights } from "@vercel/speed-insights/react";
import { Analytics } from "@vercel/analytics/react";
import { SITE_NAME, websiteJsonLd, jsonLdScript } from "@/lib/seo";
import {
  GA4_MEASUREMENT_ID,
  CLARITY_PROJECT_ID,
  captureUtmParams,
  isUntrackedPath,
  setTrackingEnabledForPath,
  trackPageView,
} from "@/lib/gtag";
import {
  hidePortalSplash,
  isPortalSplashReady,
  subscribePortalSplashReady,
} from "@/lib/portal-splash";
import { listenForAppGoogleReturn } from "@/lib/guest-app-google";
import { hidePmsSplash, isPmsSplashReady, subscribePmsSplashReady } from "@/lib/pms-splash";

// Runs synchronously while the raw HTML is still parsing, before React ever
// mounts/hydrates — a signed-in user landing on the welcome or login screen
// (a real, cold page load: Capacitor's server.url reissues one on every app
// relaunch, same as a browser back-button return) gets sent straight to the
// dashboard before the wrong screen's markup ever paints, instead of relying
// on a post-hydration useEffect that can lag behind a fixed splash-hide timer
// on a slow cold-launch network round trip. Harmless everywhere else (native
// or web): it no-ops on any path but the two portal entry screens, and a
// signed-in web visitor skipping the sign-in screen is desirable too.
const PORTAL_AUTO_RESUME_SCRIPT = `(function(){try{var p=window.location.pathname;if(p!=="/portal"&&p!=="/portal/login")return;if(localStorage.getItem("plix_portal_session")){window.location.replace("/portal/dashboard");}}catch(e){}})();`;

const GOOGLE_FONTS_HREF =
  "https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400;9..144,600;9..144,700&family=Manrope:wght@400;500;600;700&display=swap";

// Vercel Analytics' own route filter — drops every event on a staff/internal
// path (see isUntrackedPath in gtag.ts) before it's sent.
function dropUntrackedVercelEvents<T extends { url: string }>(event: T): T | null {
  try {
    return isUntrackedPath(new URL(event.url).pathname) ? null : event;
  } catch {
    return event;
  }
}

// ISO 3166-1 alpha-2 codes where every Consent Mode signal defaults to
// denied until the visitor accepts: the EU-27, the rest of the EEA
// (Iceland, Liechtenstein, Norway), the UK and Switzerland.
// prettier-ignore
const CONSENT_REQUIRED_REGIONS = [
  "AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IE",
  "IT", "LV", "LT", "LU", "MT", "NL", "PL", "PT", "RO", "SK", "SI", "ES", "SE",
  "IS", "LI", "NO",
  "GB", "CH",
];

let clarityLoaded = false;

function loadDeferredAnalytics() {
  if (clarityLoaded) return;
  clarityLoaded = true;
  const inlineScript = document.createElement("script");
  inlineScript.textContent = `
    (function(c,l,a,r,i,t,y){
      c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};
      t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;
      y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);
    })(window, document, "clarity", "script", "${CLARITY_PROJECT_ID}");
  `;
  document.head.appendChild(inlineScript);
}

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

// A code chunk from an older deploy that no longer exists (a page loaded
// before a deploy, then navigated): not a real error — reload onto the
// current version once instead of showing the error screen.
const STALE_CHUNK = /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|ChunkLoadError|Loading chunk .* failed|Unable to preload CSS/i;

/** At most one automatic reload per 30s, so a real failure can't loop. */
function mayReloadForStaleChunk(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return Date.now() - Number(sessionStorage.getItem("plix_chunk_reload") || 0) >= 30_000;
  } catch {
    return true;
  }
}

function reloadForStaleChunk(): void {
  try {
    sessionStorage.setItem("plix_chunk_reload", String(Date.now()));
  } catch {
    // storage blocked: still reload once
  }
  window.location.reload();
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  // Reload only if allowed; otherwise fall through to the normal error screen.
  const staleChunk =
    STALE_CHUNK.test(error instanceof Error ? `${error.name} ${error.message}` : String(error)) && mayReloadForStaleChunk();
  useEffect(() => {
    if (staleChunk) reloadForStaleChunk();
  }, [staleChunk]);
  if (!staleChunk) console.error(error);

  if (staleChunk) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4 text-sm text-muted-foreground">
        Updating to the latest version…
      </div>
    );
  }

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
              try {
                reset();
              } catch {
                /* ignore */
              }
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
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "google-site-verification", content: "UN-Q3qri99eXTR1wQ-Le2Wg63vXQBBx4qyRpfpAwz_A" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { name: "author", content: "The Plix Goa" },
      { name: "theme-color", content: "#0f172a" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:site", content: "@theplixgoa" },
      { property: "og:site_name", content: SITE_NAME },
      // Ensures mobile browsers/dialers and Googlebot recognize the phone
      // numbers in the LodgingBusiness/Organization schema below as
      // click-to-call, rather than skipping auto-detection.
      { name: "format-detection", content: "telephone=yes" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      { rel: "preload", as: "style", href: GOOGLE_FONTS_HREF },
      { rel: "icon", href: "/Plix_Transparent_(1)%20copy.png", type: "image/png" },
      { rel: "manifest", href: "/manifest.json" },
      {
        rel: "apple-touch-icon",
        href: "/icon-192.png",
      },
      { rel: "preconnect", href: "https://checkout.razorpay.com" },
    ],
    scripts: [
      // Google Ads (AW-18001047926) and GA4 (GA4_MEASUREMENT_ID) are both
      // hardcoded into the static shell by RootShell below, not here, since
      // they also need isInternalRoute.
      // WebSite (sitelinks search box) only, globally — this is safe to
      // repeat on every page since it isn't a business entity Google could
      // confuse with a page's own primary schema. The brand LodgingBusiness
      // itself (brandJsonLd()) is deliberately NOT rendered here anymore —
      // see its own comment in seo.ts for why doing so on every page,
      // including property pages that have their own LodgingBusiness/
      // VacationRental entity, was producing Google Rich Results' duplicate-
      // instance errors. It now renders on the homepage only (index.tsx).
      // The `id` attribute here is inert as far as TanStack Router itself is
      // concerned — its hydration/reconciliation for application/ld+json
      // scripts doesn't read it (confirmed by reading Asset.js directly: the
      // imperative append-on-hydrate code path is unconditionally skipped
      // for any non-standard script `type`, this one included). It's added
      // purely as a stable query target for manual/automated verification
      // (e.g. `document.querySelector('#global-website-jsonld')`).
      {
        type: "application/ld+json",
        id: "global-website-jsonld",
        children: jsonLdScript(websiteJsonLd()),
      },
      {
        type: "text/javascript",
        children: `(function() {
  var link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = ${JSON.stringify(GOOGLE_FONTS_HREF)};
  link.media = 'print';
  link.onload = function() { this.media = 'all'; };
  document.head.appendChild(link);
})();`,
      },
      {
        type: "text/javascript",
        children: `if ('serviceWorker' in navigator) {
  window.addEventListener('load', function() {
    navigator.serviceWorker.register('/sw.js').catch(function() {});
  });
}
// A page saved by the service worker can reference a code chunk that a newer
// deploy removed. Reload once (at most every 30s) to pick up the fresh page
// instead of leaving the app stuck.
window.addEventListener('vite:preloadError', function(e) {
  try {
    var last = Number(sessionStorage.getItem('plix_chunk_reload') || 0);
    if (Date.now() - last < 30000) return;
    sessionStorage.setItem('plix_chunk_reload', String(Date.now()));
  } catch (err) {}
  e.preventDefault();
  window.location.reload();
});`,
      },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  // Staff/internal traffic (PMS, the partner portal, the admin dashboard,
  // the guest account area) must never reach Google Ads or GA4: they
  // measure the public site and booking funnel, and a logged-in team member
  // reloading /pms all day would otherwise register as repeat "visits"
  // polluting real traffic and conversion data. See isUntrackedPath.
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const isInternalRoute = isUntrackedPath(pathname);
  return (
    <html lang="en-IN">
      <head>
        {/* React 19 auto-hoists <title>/<meta>/<link> above manually placed
            elements regardless of source order, so this doesn't render as
            the literal first byte of <head> — that's fine, since nothing in
            <head> ever paints. What matters (and what source order here
            guarantees) is that it still runs before <body> is parsed, which
            is the actual flash-prevention requirement — see the comment on
            PORTAL_AUTO_RESUME_SCRIPT above. */}
        <script dangerouslySetInnerHTML={{ __html: PORTAL_AUTO_RESUME_SCRIPT }} />
        {/* Google Ads + GA4 tags (one shared gtag.js). Hardcoded directly in the static shell, not
            via the dynamic head() scripts config below, so it's present on
            the raw response body of every GET request independent of the
            per-route head-config mechanism — except on internal routes,
            where it's omitted from the response entirely rather than loaded
            and then suppressed client-side, so staff traffic never reaches
            Google Ads' servers at all. */}
        {!isInternalRoute && (
          <>
            <script async src="https://www.googletagmanager.com/gtag/js?id=AW-18001047926" />
            {/* Consent Mode v2: default must be pushed before any config/event
                call so gtag.js (loading async above) picks it up from its
                first read of dataLayer. Everywhere: analytics granted, all ad
                signals denied. EEA + GB + CH (CONSENT_REQUIRED_REGIONS): all
                four denied — gtag applies the region-specific default over
                the global one regardless of order. CookieNotice's Accept/
                Decline then calls gtag('consent','update', ...) with all
                four granted or all four denied.
                GA4's config disables its automatic page_view: RootComponent
                sends one per route (including the first) via trackPageView,
                so client-side navigations are counted exactly once. */}
            <script
              dangerouslySetInnerHTML={{
                __html: `window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
gtag('consent', 'default', { analytics_storage: 'denied', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', region: ${JSON.stringify(CONSENT_REQUIRED_REGIONS)}, wait_for_update: 500 });
gtag('consent', 'default', { analytics_storage: 'granted', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', wait_for_update: 500 });
gtag('js', new Date());
gtag('config', 'AW-18001047926');
gtag('config', '${GA4_MEASUREMENT_ID}', { send_page_view: false });`,
              }}
            />
          </>
        )}
        <HeadContent />
        <noscript>
          <link rel="stylesheet" href={GOOGLE_FONTS_HREF} />
        </noscript>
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
  // The hotelier partner portal is a standalone native-app-style flow — no
  // public marketing header/search widget, footer, or floating WhatsApp
  // button (which lives inside SiteFooter). Checked here, not per-route,
  // since SiteHeader/SiteFooter are otherwise unconditional for every page.
  // /pms (the standalone Plix PMS) is likewise its own app with its own shell.
  const isPortalRoute = useRouterState({
    select: (s) =>
      s.location.pathname.startsWith("/portal") || s.location.pathname.startsWith("/pms"),
  });
  const isPmsRoute = useRouterState({ select: (s) => s.location.pathname.startsWith("/pms") });
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const isUntracked = isUntrackedPath(pathname);

  // Same "which screen is really correct" signal hidePortalSplash/hidePmsSplash
  // already fire from every entry route — reused here (rather than a fresh
  // hydration guess) so the animated brand splash below fades out in lockstep
  // with the native one.
  const portalSplashReady = useSyncExternalStore(
    subscribePortalSplashReady,
    isPortalSplashReady,
    () => false,
  );
  const pmsSplashReady = useSyncExternalStore(
    subscribePmsSplashReady,
    isPmsSplashReady,
    () => false,
  );

  // Clarity: public routes only, loaded once (a later hop onto a public
  // route still loads it if the session started on an internal one).
  useEffect(() => {
    if (isUntracked) return;
    if (document.readyState === "complete") {
      loadDeferredAnalytics();
      return;
    }
    window.addEventListener("load", loadDeferredAnalytics, { once: true });
    return () => window.removeEventListener("load", loadDeferredAnalytics);
  }, [isUntracked]);

  // GA4 page_view on the first render and every client-side route change
  // (the inline config sets send_page_view: false). trackPageView itself
  // no-ops on internal routes.
  useEffect(() => {
    setTrackingEnabledForPath(pathname);
    trackPageView(pathname, window.location.search);
  }, [pathname]);

  // Captures utm_* params from the landing URL once, so funnel events and
  // (eventually) the booking record can attribute the session correctly even
  // after client-side navigation strips them from later URLs.
  useEffect(() => {
    captureUtmParams();
  }, []);

  // Safety net for the native splash (see capacitor.config.ts's
  // launchAutoHide: false + portal-splash.ts / pms-splash.ts): the portal and
  // PMS welcome/login/dashboard screens each call their own hide*Splash()
  // once they know they're the right screen to reveal, but if some other
  // route is ever the first one a native cold launch lands on (a deep link,
  // an error page), nothing else would ever call it. Only one native app is
  // ever actually running a given page load, so calling both is harmless —
  // each is idempotent and only the real one's plugin bridge does anything —
  // this just guarantees an upper bound instead of a permanently-stuck splash.
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const timeout = window.setTimeout(() => {
      void hidePortalSplash();
      void hidePmsSplash();
    }, 4000);
    return () => window.clearTimeout(timeout);
  }, []);

  // Plix PMS native apps (iOS and Android): marks <html> so pms-ios-app.css
  // keeps the PMS clear of the status bar. Both apps draw the WebView edge to
  // edge (iOS contentInset "never"; Android 15+ always, and Capacitor 8 stops
  // padding it once the page declares viewport-fit=cover, which /pms does).
  // data-pms-ios-app adds the iOS-only text-size and sideways-scroll fixes.
  useEffect(() => {
    if (!isPmsRoute || !Capacitor.isNativePlatform()) return;
    const root = document.documentElement;
    const platform = Capacitor.getPlatform();
    root.setAttribute("data-pms-native-app", platform);
    if (platform === "ios") root.setAttribute("data-pms-ios-app", "");
    // Light status-bar icons over the dark header-coloured strip. Capacitor's
    // SystemBars can otherwise pick dark icons from the light app theme.
    if (platform === "android") {
      void import("@capacitor/status-bar")
        .then(({ StatusBar, Style }) => StatusBar.setStyle({ style: Style.Dark }))
        .catch(() => undefined);
    }
    return () => {
      root.removeAttribute("data-pms-native-app");
      root.removeAttribute("data-pms-ios-app");
    };
  }, [isPmsRoute]);

  // The other half of the Android Google sign-in bridge (see
  // pms-google-button.tsx and pms_.auth.callback.tsx): the Custom Tab that
  // actually completed OAuth hands off to this app via a deep link to
  // com.plix.pms://oauth-callback?token=... (registered in that project's
  // own AndroidManifest.xml), which Capacitor surfaces here as an
  // appUrlOpen event. Redeeming the token happens from inside this WebView
  // specifically so the resulting Set-Cookie lands in its own cookie jar,
  // not the Custom Tab's — that's the entire reason this round trip needs a
  // token instead of just trusting the Custom Tab's own session.
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let cancelled = false;
    let handle: { remove: () => void } | undefined;
    void import("@capacitor/app").then(({ App }) => {
      if (cancelled) return;
      // Cold start from an App Link: the WebView opens on /pms/login (see
      // capacitor.config.ts), so move to the linked page once per launch.
      void App.getLaunchUrl()
        .then((launch) => {
          if (cancelled || !launch?.url) return;
          const url = new URL(launch.url);
          if (url.protocol !== "https:" || url.hostname !== "theplixgoa.com" || !url.pathname.startsWith("/pms")) return;
          const target = url.pathname + url.search;
          if (sessionStorage.getItem("plix_pms_launch_url_done") === launch.url) return;
          sessionStorage.setItem("plix_pms_launch_url_done", launch.url);
          if (target !== window.location.pathname + window.location.search) window.location.href = target;
        })
        .catch(() => undefined);
      void App.addListener("appUrlOpen", (data: { url: string }) => {
        let url: URL;
        try {
          url = new URL(data.url);
        } catch {
          return;
        }
        // App Link (https://theplixgoa.com/pms/…, e.g. from a WhatsApp
        // alert) while the app is already running: load that exact page.
        if (url.protocol === "https:" && url.hostname === "theplixgoa.com" && url.pathname.startsWith("/pms")) {
          const target = url.pathname + url.search;
          if (target !== window.location.pathname + window.location.search) window.location.href = target;
          return;
        }
        if (url.protocol !== "com.plix.pms:" || url.hostname !== "oauth-callback") return;
        // iOS opens Google sign-in in an in-app Safari sheet that stays on
        // top after handing back; close it (Android's Custom Tab goes away on its own).
        if (Capacitor.getPlatform() === "ios") void import("@capacitor/browser").then(({ Browser }) => Browser.close()).catch(() => undefined);
        const token = url.searchParams.get("token");
        if (!token) return;
        void pms<{ success: true; redirect: string }>("auth/handoff/complete", {
          method: "POST",
          body: JSON.stringify({ token }),
        })
          .then((res) => {
            window.location.href = res.redirect || "/pms";
          })
          .catch(() => {
            window.location.href = "/pms/login";
          });
      }).then((sub) => {
        if (cancelled) sub.remove();
        else handle = sub;
      });
    });
    return () => {
      cancelled = true;
      handle?.remove();
    };
  }, []);

  // Guest Android app: finish a Google sign-in returning from its Custom Tab.
  useEffect(() => (isPortalRoute ? undefined : listenForAppGoogleReturn()), [isPortalRoute]);

  if (isPortalRoute) {
    return (
      <QueryClientProvider client={queryClient}>
        <div className="min-h-screen overflow-x-clip bg-background">
          <Outlet />
        </div>
        <BrandSplashScreen ready={isPmsRoute ? pmsSplashReady : portalSplashReady} />
        {isPmsRoute && <PmsAppHandoffBanner />}
        <Toaster position="top-center" richColors />
        <SpeedInsights />
        <Analytics beforeSend={dropUntrackedVercelEvents} />
      </QueryClientProvider>
    );
  }

  return (
    <QueryClientProvider client={queryClient}>
      <div className="flex min-h-screen flex-col overflow-x-clip bg-background">
        {/* The homepage brings its own floating nav and footer. */}
        {pathname !== "/" && pathname !== "/retreats" && <SiteHeader />}
        {/* overflow-x-clip, not -hidden: per the CSS overflow spec, setting
            overflow-x to anything but visible/clip (hidden/auto/scroll)
            forces the browser to compute overflow-y as auto too, which turns
            this element into a new scroll container/containing block and
            silently breaks position: sticky for every descendant that
            expects to stick relative to the page's own scroll (the site
            header, PropertySubNav, the property page's booking sidebar,
            etc.) — clip prevents the same horizontal bleed without that
            side effect. */}
        <main className="flex-1 overflow-x-clip">
          {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
          <Outlet />
        </main>
        <SiteFooter fabsOnly={pathname === "/" || pathname === "/retreats"} />
      </div>
      <Toaster position="top-center" richColors />
      <CookieNotice />
      <GuestPhonePrompt />
      <CallbackSheet />
      <LeadCaptureGate />
      <SpeedInsights />
      <Analytics beforeSend={dropUntrackedVercelEvents} />
    </QueryClientProvider>
  );
}
