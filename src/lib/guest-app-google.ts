// Client half of the guest Android app's Google sign-in (see
// guest-app-auth.server.ts). Every function is a no-op outside com.theplix.app.
import { Capacitor } from "@capacitor/core";

export const GUEST_APP_ID = "com.theplix.app";
const VERIFIER_KEY = "plix_app_google_verifier";

/** True only in a guest-app build that can open a Custom Tab (versionCode 4+). */
export async function canUseAppGoogleSignIn(): Promise<boolean> {
  if (!Capacitor.isNativePlatform() || !Capacitor.isPluginAvailable("Browser") || !Capacitor.isPluginAvailable("App")) return false;
  const { App } = await import("@capacitor/app");
  return (await App.getInfo().catch(() => null))?.id === GUEST_APP_ID;
}

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

/** Opens the Custom Tab; resolves once it closes. A completed sign-in reloads the page first. */
export async function openAppGoogleSignIn(): Promise<void> {
  const verifier = hex(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
  // localStorage, not memory: Android may kill the app while the tab is open.
  localStorage.setItem(VERIFIER_KEY, verifier);
  const { Browser } = await import("@capacitor/browser");
  await new Promise<void>((resolve, reject) => {
    void Browser.addListener("browserFinished", () => {
      void Browser.removeAllListeners();
      // Time for the returning link to finish before this counts as cancelled.
      window.setTimeout(resolve, 4000);
    });
    Browser.open({ url: `${window.location.origin}/app-signin?challenge=${challenge}` }).catch(reject);
  });
}

async function redeem(link: string | undefined): Promise<void> {
  if (!link?.startsWith(`${GUEST_APP_ID}://oauth-callback`)) return;
  const token = new URL(link).searchParams.get("token");
  const verifier = localStorage.getItem(VERIFIER_KEY);
  if (!token || !verifier) return;
  localStorage.removeItem(VERIFIER_KEY); // once only; also stops the launch link replaying after the reload
  const res = await fetch("/api/auth/app-handoff/complete", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token, verifier }),
  });
  if (res.ok) window.location.reload();
}

/** Finishes a sign-in when the Custom Tab links back into the app. Returns a cleanup. */
export function listenForAppGoogleReturn(): () => void {
  if (!Capacitor.isNativePlatform() || !Capacitor.isPluginAvailable("App")) return () => {};
  let cancelled = false;
  let handle: { remove: () => Promise<void> } | undefined;
  const run = (url: string | undefined) => void redeem(url).catch((err) => console.error("[app-google]", err));
  void import("@capacitor/app").then(async ({ App }) => {
    if (cancelled) return;
    const sub = await App.addListener("appUrlOpen", (e) => run(e.url));
    if (cancelled) void sub.remove();
    else handle = sub;
    run((await App.getLaunchUrl().catch(() => undefined))?.url); // app was killed meanwhile
  });
  return () => {
    cancelled = true;
    void handle?.remove();
  };
}
