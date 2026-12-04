// Two small guest follow-ups mounted once on public pages (__root.tsx):
//  • GuestPhonePrompt — a signed-in guest with no mobile on their account
//    (e.g. signed up with Google) is asked for it once per browser session.
//  • CallbackSheet — opens the moment a Call button is tapped ("Connecting to
//    our Goa Concierge… Didn't go through? Request a 2-minute callback"),
//    and stays there for when the guest comes back from the dialer.
import { useEffect, useState } from "react";
import { PhoneCall, Smartphone, X } from "lucide-react";
import { toast } from "sonner";
import { PhoneField } from "@/components/plix/phone-field";
import { CALL_TAP_EVENT, CALL_TAP_START_EVENT, type CallTapDetail, type CallTapOutcome } from "@/lib/call-tap";
import { CONCIERGE_PHONE } from "@/lib/concierge";
import { getGuestUser, onGuestAuthChange } from "@/lib/guest-auth";
import { formatGuestPhone, validateGuestPhone } from "@/lib/guest-phone";
import { trackFunnelEvent } from "@/lib/gtag";

const field =
  "rounded-xl border border-input bg-background px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-ring/40 min-h-[44px]";

async function fetchAccountPhone(): Promise<{ signedIn: boolean; phone: string | null }> {
  try {
    const res = await fetch("/api/account/phone", { credentials: "same-origin" });
    if (!res.ok) return { signedIn: false, phone: null };
    const data = (await res.json()) as { phone?: string | null };
    return { signedIn: true, phone: data.phone ?? null };
  } catch {
    return { signedIn: false, phone: null };
  }
}

const PROMPT_LATER_KEY = "plix_phone_prompt_later";

export function GuestPhonePrompt() {
  const [open, setOpen] = useState(false);
  const [cc, setCc] = useState("91");
  const [number, setNumber] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      if (!getGuestUser()) return setOpen(false);
      try {
        if (sessionStorage.getItem(PROMPT_LATER_KEY)) return;
      } catch {
        // storage blocked: ask anyway
      }
      const { signedIn, phone } = await fetchAccountPhone();
      if (!cancelled && signedIn && !phone) setOpen(true);
    };
    void check();
    const off = onGuestAuthChange(() => void check());
    return () => {
      cancelled = true;
      off();
    };
  }, []);

  if (!open) return null;

  const later = () => {
    try {
      sessionStorage.setItem(PROMPT_LATER_KEY, "1");
    } catch {
      // ignore
    }
    setOpen(false);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const v = validateGuestPhone(cc, number);
    if (!v.ok) return setError(v.error);
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/account/phone", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: v.phone }),
      });
      const data = (await res.json()) as { success?: boolean; error?: string };
      if (!data.success) throw new Error(data.error ?? "Could not save your number.");
      toast.success("Thanks — your number is saved.");
      setOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save your number.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/45 p-4 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="phone-prompt-title">
      <form onSubmit={save} className="w-full max-w-sm rounded-3xl bg-card p-6 shadow-2xl">
        <span className="flex size-11 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Smartphone className="size-5" aria-hidden />
        </span>
        <h2 id="phone-prompt-title" className="mt-4 text-xl font-semibold text-navy">
          One last step
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">Add your mobile / WhatsApp number so our team can reach you about your stays.</p>
        <PhoneField countryCode={cc} number={number} onCountryCode={setCc} onNumber={setNumber} autoFocus className="mt-4" inputClassName={field} />
        {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
        <button type="submit" disabled={saving} className="mt-4 w-full rounded-full bg-navy px-5 py-3 text-sm font-semibold text-navy-foreground disabled:opacity-60">
          {saving ? "Saving…" : "Save and continue"}
        </button>
        <button type="button" onClick={later} className="mt-2 w-full py-2 text-xs text-muted-foreground hover:text-foreground">
          Remind me later
        </button>
      </form>
    </div>
  );
}

export function CallbackSheet() {
  type Tap = { outcome: CallTapOutcome | null; ctaLocation: string; propertySlug: string | null };
  const [tap, setTap] = useState<Tap | null>(null);
  const [account, setAccount] = useState<{ signedIn: boolean; phone: string | null }>({ signedIn: false, phone: null });
  const [cc, setCc] = useState("91");
  const [number, setNumber] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "done">("idle");
  const [error, setError] = useState("");

  useEffect(() => {
    const onStart = (e: Event) => {
      const d = (e as CustomEvent<{ ctaLocation: string; propertySlug: string | null }>).detail;
      setTap({ outcome: null, ctaLocation: d.ctaLocation, propertySlug: d.propertySlug });
      setState("idle");
      setError("");
      if (getGuestUser()) void fetchAccountPhone().then(setAccount);
      else setAccount({ signedIn: false, phone: null });
    };
    const onResult = (e: Event) => {
      const d = (e as CustomEvent<CallTapDetail>).detail;
      setTap((t) => (t ? { ...t, outcome: d.outcome } : t));
    };
    window.addEventListener(CALL_TAP_START_EVENT, onStart);
    window.addEventListener(CALL_TAP_EVENT, onResult);
    return () => {
      window.removeEventListener(CALL_TAP_START_EVENT, onStart);
      window.removeEventListener(CALL_TAP_EVENT, onResult);
    };
  }, []);

  if (!tap) return null;

  const request = async (e?: React.FormEvent) => {
    e?.preventDefault();
    let phone = account.phone;
    if (!phone) {
      const v = validateGuestPhone(cc, number);
      if (!v.ok) return setError(v.error);
      phone = v.phone;
    }
    setState("sending");
    setError("");
    try {
      const res = await fetch("/api/leads/callback-request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone, page: window.location.pathname, outcome: tap.outcome ?? "pending", cta_location: tap.ctaLocation, property_slug: tap.propertySlug }),
      });
      const data = (await res.json()) as { success?: boolean; reason?: string };
      if (!data.success) throw new Error(data.reason ?? "Could not send your request.");
      trackFunnelEvent("submit_enquiry", { ...(tap.propertySlug ? { property_slug: tap.propertySlug } : {}), location: "instant_callback" });
      setState("done");
    } catch (err) {
      setState("idle");
      setError(err instanceof Error ? err.message : "Could not send your request.");
    }
  };

  return (
    <div
      className="fixed inset-x-0 z-[70] flex justify-center px-4"
      style={{ bottom: "calc(1rem + env(safe-area-inset-bottom) + var(--sticky-cta-h, 0px))" }}
      role="dialog"
      aria-label="Request a callback"
    >
      <div className="animate-rise w-full max-w-md rounded-3xl border border-border bg-card p-4 shadow-2xl sm:p-5">
        <div className="flex items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
            <PhoneCall className="size-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            {state === "done" ? (
              <>
                <p className="font-semibold text-navy">Callback requested</p>
                <p className="mt-0.5 text-sm text-muted-foreground">Our Goa concierge will call you back in about 2 minutes.</p>
              </>
            ) : (
              <>
                <p className="font-semibold text-navy">
                  {tap.outcome === "dialer_not_opened" ? (
                    "Didn’t go through?"
                  ) : (
                    <>
                      Connecting to our Goa Concierge <span className="whitespace-nowrap">({CONCIERGE_PHONE})…</span>
                    </>
                  )}
                </p>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  {tap.outcome === "dialer_not_opened" ? "Request a 2-minute callback from our Goa concierge." : "Didn’t go through? Request a 2-minute callback."}
                </p>
              </>
            )}
          </div>
          <button type="button" onClick={() => setTap(null)} aria-label="Close" className="flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted">
            <X className="size-4" />
          </button>
        </div>
        {state !== "done" &&
          (account.phone ? (
            <button
              type="button"
              onClick={() => void request()}
              disabled={state === "sending"}
              className="mt-4 w-full rounded-full bg-navy px-5 py-3 text-sm font-semibold text-navy-foreground disabled:opacity-60"
            >
              {state === "sending" ? "Requesting…" : `Call me back on ${formatGuestPhone(account.phone) ?? account.phone}`}
            </button>
          ) : (
            <form onSubmit={request} className="mt-4 grid gap-2">
              <PhoneField countryCode={cc} number={number} onCountryCode={setCc} onNumber={setNumber} inputClassName={field} />
              <button type="submit" disabled={state === "sending"} className="rounded-full bg-navy px-5 py-3 text-sm font-semibold text-navy-foreground disabled:opacity-60">
                {state === "sending" ? "Requesting…" : "Call me back"}
              </button>
            </form>
          ))}
        {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
      </div>
    </div>
  );
}
