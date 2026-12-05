// Every Call / WhatsApp link on the public site goes through this: one
// capture-phase click listener (so no button needs changing) stops the
// tel: / WhatsApp navigation, asks for the visitor's mobile number, saves it
// as a lead (POST /api/leads/capture, which alerts the Leads WhatsApp group),
// and only then dials or opens WhatsApp. There is no way past the form
// without a valid number; closing it simply cancels the tap.
//
// Opt a link out with data-lead-gate="off" on it or an ancestor. Staff and
// account pages (gtag.ts isUntrackedPath) are never gated.
import { useEffect, useState, type FormEvent } from "react";
import { Check, Copy, MessageCircle, PhoneCall, X } from "lucide-react";
import { PhoneField } from "@/components/plix/phone-field";
import { CONCIERGE_PHONE } from "@/lib/concierge";
import { currentPropertySlugFromPath, getStoredUtmSource, isUntrackedPath, propertyNameForSlug } from "@/lib/gtag";
import { validateGuestPhone } from "@/lib/guest-phone";
import { getInquiryPrefill } from "@/lib/inquiry-prefill";
import { beginGatedLeadClick, reportLeadCapture, type LeadClickParams } from "@/lib/lead-tracker";

type Channel = "call" | "whatsapp";
type Pending = { channel: Channel; digits: string; originalText: string | null; params: () => LeadClickParams | null };

const CONTACT_KEY = "plix_lead_contact";
const field =
  "rounded-xl border border-input bg-background px-3 py-2.5 text-base outline-none focus:ring-2 focus:ring-ring/40 min-h-[44px]";

/** The link's channel and destination number, or null for any other link. */
function readLink(a: HTMLAnchorElement): Omit<Pending, "params"> | null {
  const href = a.getAttribute("href") ?? "";
  if (/^tel:/i.test(href)) {
    const digits = href.slice(4).replace(/\D/g, "");
    return digits ? { channel: "call", digits, originalText: null } : null;
  }
  let url: URL;
  try {
    url = new URL(href, window.location.href);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^www\./, "");
  if (host === "wa.me") {
    return { channel: "whatsapp", digits: url.pathname.replace(/\D/g, ""), originalText: url.searchParams.get("text") };
  }
  if ((host === "api.whatsapp.com" || host === "whatsapp.com") && url.pathname.startsWith("/send")) {
    return { channel: "whatsapp", digits: (url.searchParams.get("phone") ?? "").replace(/\D/g, ""), originalText: url.searchParams.get("text") };
  }
  return null;
}

function isMobileDevice(): boolean {
  const ua = navigator.userAgent;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

const prettyDate = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y!, m! - 1, d!).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
};

function whatsappText(p: { slug: string | null; intent: LeadClickParams["intent"]; originalText: string | null }): string {
  const name = propertyNameForSlug(p.slug);
  if (!name || p.intent === "partner_onboarding") return p.originalText || "Hi The Plix team! I'd like to know more about your stays in Goa.";
  const stay = getInquiryPrefill();
  const dates = stay?.checkIn && stay.checkOut ? ` for ${prettyDate(stay.checkIn)} – ${prettyDate(stay.checkOut)}` : "";
  const guests = stay?.guests ? ` (${stay.guests} guests)` : "";
  return `Hi The Plix team! I'm interested in ${name}${dates}${guests}. Please share availability and your best direct rate.`;
}

function displayNumber(digits: string): string {
  return digits === CONCIERGE_PHONE.replace(/\D/g, "") ? CONCIERGE_PHONE : `+${digits}`;
}

function readSavedContact(): { cc: string; number: string; name: string } | null {
  try {
    const v = JSON.parse(localStorage.getItem(CONTACT_KEY) ?? "null") as { cc?: string; number?: string; name?: string } | null;
    return v?.number ? { cc: v.cc || "91", number: v.number, name: v.name ?? "" } : null;
  } catch {
    return null;
  }
}

async function postCapture(body: object): Promise<boolean> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), 5000);
  try {
    const res = await fetch("/api/leads/capture", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      credentials: "same-origin",
      signal: ctrl.signal,
      keepalive: true,
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    window.clearTimeout(timer);
  }
}

export function LeadCaptureGate() {
  const [pending, setPending] = useState<Pending | null>(null);
  const [cc, setCc] = useState("91");
  const [number, setNumber] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [stage, setStage] = useState<"form" | "sending" | "done">("form");
  const [saved, setSaved] = useState(true);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0) return;
      const a = (e.target as Element | null)?.closest?.("a[href]");
      if (!(a instanceof HTMLAnchorElement) || a.closest('[data-lead-gate="off"]')) return;
      if (isUntrackedPath(window.location.pathname)) return;
      const link = readLink(a);
      if (!link) return;
      e.preventDefault();
      const params = beginGatedLeadClick();
      const contact = readSavedContact();
      setCc(contact?.cc ?? "91");
      setNumber(contact?.number ?? "");
      setName(contact?.name ?? "");
      setError(null);
      setStage("form");
      setCopied(false);
      setPending({ ...link, params });
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  useEffect(() => {
    if (!pending) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPending(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pending]);

  if (!pending) return null;
  const { channel } = pending;
  const target = displayNumber(pending.digits || CONCIERGE_PHONE.replace(/\D/g, ""));

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!pending || stage === "sending") return;
    const v = validateGuestPhone(cc, number);
    if (!v.ok) {
      setError(v.error);
      return;
    }
    setError(null);
    const slug = pending.params()?.propertySlug || currentPropertySlugFromPath() || null;
    const params: LeadClickParams = {
      intent: slug ? "guest_booking" : "general",
      ctaLocation: "link",
      ...(pending.params() ?? {}),
      channel,
      propertySlug: slug,
    };
    const mobile = isMobileDevice();
    // Desktop WhatsApp opens in a new tab; open it now, while this is still
    // the guest's own click, so the browser doesn't block it as a pop-up.
    const tab = channel === "whatsapp" && !mobile ? window.open("", "_blank") : null;
    setStage("sending");

    const stay = getInquiryPrefill();
    const ok = await postCapture({
      phone: v.phone,
      name: name.trim() || null,
      channel,
      propertySlug: slug,
      pageUrl: window.location.pathname,
      checkIn: stay?.checkIn || null,
      checkOut: stay?.checkOut || null,
      guests: stay?.guests ?? null,
      utmSource: getStoredUtmSource(),
      ctaLocation: params.ctaLocation,
      intent: params.intent,
    });
    setSaved(ok);
    try {
      localStorage.setItem(CONTACT_KEY, JSON.stringify({ cc, number, name: name.trim() }));
    } catch {
      // private mode: they just type it again next time
    }
    reportLeadCapture(params);

    const digits = pending.digits || CONCIERGE_PHONE.replace(/\D/g, "");
    if (channel === "whatsapp") {
      const url = `https://wa.me/${digits}?text=${encodeURIComponent(whatsappText({ slug, intent: params.intent, originalText: pending.originalText }))}`;
      setPending(null);
      if (tab) {
        tab.opener = null;
        tab.location.href = url;
      } else {
        window.location.href = url;
      }
      return;
    }
    // Dial on every device. Desktop browsers with a calling app (FaceTime,
    // Phone Link, Skype) open it; without one nothing happens, and the
    // confirmation behind it offers Copy Number and the 5-minute callback.
    setStage("done");
    window.location.href = `tel:+${digits}`;
  }

  async function copyNumber() {
    try {
      await navigator.clipboard.writeText(target);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  const Icon = channel === "call" ? PhoneCall : MessageCircle;
  return (
    <div
      className="fixed inset-0 z-[95] flex items-end justify-center bg-black/45 p-4 sm:items-center"
      onClick={(e) => {
        if (e.target === e.currentTarget) setPending(null);
      }}
      data-lead-gate="off"
    >
      <div role="dialog" aria-modal="true" aria-labelledby="lead-gate-title" className="animate-rise w-full max-w-sm rounded-3xl bg-card p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <span className="flex size-11 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Icon className="size-5" aria-hidden />
          </span>
          <button type="button" onClick={() => setPending(null)} aria-label="Close" className="flex size-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted">
            <X className="size-4" />
          </button>
        </div>

        {stage === "done" ? (
          <>
            <h2 id="lead-gate-title" className="mt-4 text-xl font-semibold text-navy">
              {saved ? "You're all set" : "Please call us directly"}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {saved
                ? "Your number is registered! If your browser doesn't open a dialer, expect a callback from our team within 5 minutes."
                : "We couldn't register your number just now. Please call our concierge on the number below."}
            </p>
            <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl border border-border bg-background px-4 py-3">
              <span className="text-lg font-semibold tracking-wide text-navy">{target}</span>
              <button
                type="button"
                onClick={() => void copyNumber()}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-navy px-4 py-2 text-sm font-semibold text-navy-foreground"
              >
                {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
                {copied ? "Copied" : "Copy Number"}
              </button>
            </div>
          </>
        ) : (
          <form onSubmit={(e) => void submit(e)} noValidate>
            <h2 id="lead-gate-title" className="mt-4 text-xl font-semibold text-navy">
              {channel === "call" ? "Call our Goa concierge" : "Chat with us on WhatsApp"}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">Enter your mobile number to continue.</p>
            <label className="mt-4 block text-xs font-semibold text-muted-foreground">Mobile number</label>
            <PhoneField countryCode={cc} number={number} onCountryCode={setCc} onNumber={setNumber} autoFocus inputMode="tel" className="mt-1" inputClassName={field} />
            <label className="mt-3 block text-xs font-semibold text-muted-foreground" htmlFor="lead-gate-name">
              Name <span className="font-normal">(optional)</span>
            </label>
            <input
              id="lead-gate-name"
              type="text"
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value.slice(0, 120))}
              className={`mt-1 w-full ${field}`}
            />
            {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
            <button
              type="submit"
              disabled={stage === "sending"}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-full bg-navy px-5 py-3 text-sm font-semibold text-navy-foreground disabled:opacity-60"
            >
              <Icon className="size-4" aria-hidden />
              {stage === "sending" ? "Connecting…" : channel === "call" ? "Continue to call" : "Continue to WhatsApp"}
            </button>
            <p className="mt-3 text-center text-xs text-muted-foreground">
              {channel === "call"
                ? "In case the call doesn't connect, expect a callback from our team within 5 minutes."
                : "In case WhatsApp doesn't open, expect a callback from our team within 5 minutes."}
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
