// Client-side tracker for every Call / WhatsApp button on the public site.
// The one place those taps are reported: it logs the tap to lead_clicks (via
// POST /api/track-lead, non-blocking) and sends exactly one GA4 event,
// lead_call or lead_whatsapp. Call sites must not send their own GA4 event.
import { startCallTap } from "@/lib/call-tap";
import { currentPropertySlugFromPath, GA4_MEASUREMENT_ID, isUntrackedPath, propertyNameForSlug } from "@/lib/gtag";

export type LeadClickParams = {
  channel: "call" | "whatsapp";
  intent: "guest_booking" | "partner_onboarding" | "general";
  propertySlug?: string | null;
  ctaLocation: string;
};

export function trackLeadClick(params: LeadClickParams): void {
  if (typeof window === "undefined") return;

  const payload = JSON.stringify({
    channel: params.channel,
    intent: params.intent,
    property_slug: params.propertySlug || null,
    cta_location: params.ctaLocation,
    source_path: window.location.pathname,
    referrer: document.referrer || null,
  });

  // Non-blocking beacon so tel:/wa.me navigation is never delayed —
  // sendBeacon queues the request and returns immediately, surviving the
  // page unload that opening tel:/wa.me triggers. A plain fetch would risk
  // being cancelled mid-flight by that same navigation on a browser without
  // sendBeacon, hence the keepalive fallback.
  try {
    if (navigator.sendBeacon) {
      const blob = new Blob([payload], { type: "application/json" });
      navigator.sendBeacon("/api/track-lead", blob);
    } else {
      void fetch("/api/track-lead", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: payload,
        keepalive: true,
      }).catch(() => {
        // Never block or surface a failure here — the guest is already
        // on their way to the dialer/WhatsApp.
      });
    }
  } catch {
    // Same — a tracking failure must never interfere with the actual CTA.
  }

  // Call taps: find out whether the dialer opened (see call-tap.ts); the
  // "Didn't connect?" callback sheet follows from that.
  if (params.channel === "call") startCallTap({ ctaLocation: params.ctaLocation, propertySlug: params.propertySlug ?? null });

  if (typeof window.gtag === "function" && !isUntrackedPath(window.location.pathname)) {
    const slug = params.propertySlug || currentPropertySlugFromPath();
    try {
      window.gtag("event", `lead_${params.channel}`, {
        send_to: GA4_MEASUREMENT_ID,
        property_name: propertyNameForSlug(slug),
        property_slug: slug,
        page_path: window.location.pathname,
        cta_location: params.ctaLocation,
        lead_intent: params.intent,
      });
    } catch {
      // Tracking must never interfere with the CTA itself.
    }
  }
}
