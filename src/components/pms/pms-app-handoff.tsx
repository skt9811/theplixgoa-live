// Android browsers only (never inside the Plix PMS app itself, never on
// desktop): a slim "Open in Plix PMS App" bar on /pms/* pages. It launches
// the installed app straight to the same page through an intent:// URL,
// and falls back to this web page when the app isn't installed. The web
// login underneath keeps working exactly as before.
import { useEffect, useState } from "react";
import { useRouterState } from "@tanstack/react-router";
import { Capacitor } from "@capacitor/core";
import { ExternalLink, X } from "lucide-react";
import { peekPmsReturnTo } from "@/lib/pms-return-to";

export const PMS_APP_PACKAGE = "com.plix.pms";
const DISMISS_KEY = "plix_pms_app_banner_dismissed";

/** intent:// URL that opens `path` in the Plix PMS app, else `fallback` in the browser. */
export function pmsAppIntentUrl(path: string, fallback: string): string {
  return `intent://theplixgoa.com${path}#Intent;scheme=https;package=${PMS_APP_PACKAGE};S.browser_fallback_url=${encodeURIComponent(fallback)};end`;
}

export function PmsAppHandoffBanner() {
  const [href, setHref] = useState<string | null>(null);
  // Re-target the link when the PMS page changes without a reload.
  const location = useRouterState({ select: (s) => s.location.href });

  useEffect(() => {
    if (Capacitor.isNativePlatform()) return;
    if (!/Android/i.test(navigator.userAgent)) return;
    try {
      if (sessionStorage.getItem(DISMISS_KEY)) return;
    } catch {
      // show it
    }
    const here = window.location.pathname + window.location.search;
    // On the login page, open the page they were sent here from.
    const target = window.location.pathname.startsWith("/pms/login") ? (peekPmsReturnTo() ?? "/pms") : here;
    setHref(pmsAppIntentUrl(target, window.location.href));
  }, [location]);

  if (!href) return null;
  const dismiss = () => {
    try {
      sessionStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // ignore
    }
    setHref(null);
  };
  return (
    <div className="fixed inset-x-0 top-0 z-[100] flex items-center gap-2 border-b border-emerald-900/10 bg-[#0E231D] px-3 py-2 pt-[calc(0.5rem+env(safe-area-inset-top))] text-white shadow-lg">
      <a href={href} className="flex flex-1 items-center justify-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-semibold text-[#0E231D]">
        <ExternalLink className="size-4" aria-hidden />
        Open in Plix PMS App
      </a>
      <button type="button" onClick={dismiss} aria-label="Continue in browser" className="flex size-9 items-center justify-center rounded-full text-white/80 hover:bg-white/10">
        <X className="size-4" />
      </button>
    </div>
  );
}
