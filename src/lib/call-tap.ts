// Client-side. After a Call button tap, works out whether the phone's dialer
// actually opened: opening tel: sends the page to the background, so a
// visibilitychange to "hidden" (or pagehide) within 2.5 s means the dialer
// opened; no change means the tap went nowhere (desktop, cancelled prompt).
// iOS first shows a "Call …?" confirm that only blurs the page, so a blur
// extends the wait to 8 s for the guest to confirm.
//
// The result is logged to /api/leads/call-tap (beacon, survives the page
// going to the background) and announced on window as CALL_TAP_EVENT, which
// the "Didn't connect?" callback sheet listens for.

export const CALL_TAP_EVENT = "plix:call-tap";
/** Fired the moment a Call button is tapped (before the dialer check settles). */
export const CALL_TAP_START_EVENT = "plix:call-tap-start";
export type CallTapOutcome = "dialer_opened" | "dialer_not_opened";
export type CallTapDetail = { outcome: CallTapOutcome; ctaLocation: string; propertySlug: string | null };

let active = false;

function beacon(url: string, payload: object): void {
  const body = JSON.stringify(payload);
  try {
    if (navigator.sendBeacon?.(url, new Blob([body], { type: "application/json" }))) return;
  } catch {
    // fall through to fetch
  }
  void fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true }).catch(() => undefined);
}

export function startCallTap(opts: { ctaLocation: string; propertySlug?: string | null }): void {
  if (typeof window === "undefined" || active) return;
  active = true;
  const propertySlug = opts.propertySlug || null;
  window.dispatchEvent(new CustomEvent<{ ctaLocation: string; propertySlug: string | null }>(CALL_TAP_START_EVENT, { detail: { ctaLocation: opts.ctaLocation, propertySlug } }));
  let settled = false;
  let blurred = false;
  const timers: number[] = [];

  const settle = (outcome: CallTapOutcome) => {
    if (settled) return;
    settled = true;
    active = false;
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("pagehide", onHidden);
    window.removeEventListener("blur", onBlur);
    timers.forEach((t) => window.clearTimeout(t));
    beacon("/api/leads/call-tap", { outcome, page: window.location.pathname, cta_location: opts.ctaLocation, property_slug: propertySlug });
    const detail: CallTapDetail = { outcome, ctaLocation: opts.ctaLocation, propertySlug };
    window.dispatchEvent(new CustomEvent<CallTapDetail>(CALL_TAP_EVENT, { detail }));
  };
  const onHidden = () => settle("dialer_opened");
  const onVisibility = () => {
    if (document.visibilityState === "hidden") onHidden();
  };
  const onBlur = () => {
    blurred = true;
  };

  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("pagehide", onHidden);
  window.addEventListener("blur", onBlur);
  timers.push(
    window.setTimeout(() => {
      if (!blurred) settle("dialer_not_opened");
    }, 2500),
    window.setTimeout(() => settle("dialer_not_opened"), 8000),
  );
}
