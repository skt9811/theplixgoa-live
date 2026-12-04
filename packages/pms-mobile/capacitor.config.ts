import type { CapacitorConfig } from "@capacitor/cli";

// Plix PMS is a thin native wrapper around the live PMS (theplixgoa.com/pms),
// not a bundled copy: the PMS relies on server-rendered pages, an HttpOnly
// session cookie and live /api/pms calls, none of which a static webDir can
// provide. `www/` only exists because the Capacitor CLI requires a webDir;
// server.url overrides it at runtime. Independent of the Plix Partner app
// (com.plix.partner): separate appId, project, signing key and listing.
const config: CapacitorConfig = {
  appId: "com.plix.pms",
  appName: "Plix PMS",
  webDir: "www",
  server: {
    url: "https://theplixgoa.com/pms/login",
    cleartext: false,
    // Links to other hosts (WhatsApp, Google Maps, tel:) open outside the app.
    allowNavigation: ["theplixgoa.com"],
  },
  android: {
    backgroundColor: "#0E231D",
  },
  // iOS only (ios/, see README). "never" makes the WebView edge-to-edge (no
  // white strip above the header); the /pms pages opt into viewport-fit=cover
  // and keep clear of the status bar / Dynamic Island and home indicator with
  // env(safe-area-inset-*) (src/components/pms/pms-ios-app.css). The
  // background is the cream the PMS's own animated splash starts on
  // (BrandSplashScreen), shown only before the page's first paint.
  // (StatusBar.overlaysWebView is deliberately not set: it only applies on
  // Android and would change the Android app.)
  ios: {
    contentInset: "never",
    backgroundColor: "#F6F1EA",
    // Safari → Develop → [iPhone] → Plix PMS can inspect the WebView.
    webContentsDebuggingEnabled: true,
    // No Safari link-preview popups when a staff member long-presses a row.
    allowsLinkPreview: false,
  },
  plugins: {
    SplashScreen: {
      // Manual hide (src/lib/pms-splash.ts) instead of a fixed timer — a
      // fixed launchShowDuration could elapse mid cold-launch network round
      // trip and reveal the WebView's in-progress content (un-hydrated text,
      // the wrong theme briefly) before the app knew which screen to show.
      launchAutoHide: false,
      // Matches BrandSplashScreen's pastel gradient's first stop. NOTE: this
      // only controls the letterbox area around drawable/splash.png, not the
      // image itself — see android/app/src/main/res/values/styles.xml and
      // drawable/splash.png, which are a full-bleed "midnight emerald" brand
      // asset this config value can't repaint. Flagged to the user; not
      // changed here without a design decision on the icon's contrast.
      backgroundColor: "#F6F1EA",
      showSpinner: false,
      androidScaleType: "CENTER_INSIDE",
    },
    StatusBar: {
      style: "DARK",
      backgroundColor: "#0E231D",
    },
    // Android shows/plays notification channels on its own (see pms-push.ts's
    // createChannel calls); this only matters for a future iOS build, where
    // it controls whether a push while foregrounded still banners/chimes.
    PushNotifications: {
      presentationOptions: ["badge", "sound", "alert"],
    },
  },
};

export default config;
