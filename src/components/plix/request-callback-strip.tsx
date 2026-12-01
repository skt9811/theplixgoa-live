import { useEffect, useState } from "react";
import { CircleCheck, PhoneCall, Plus } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PhoneField } from "@/components/plix/phone-field";
import { SITE_PHONE_1 } from "@/lib/seo";
import { currentPropertySlugFromPath, trackEvent, trackFunnelEvent } from "@/lib/gtag";
import { validateGuestPhone } from "@/lib/guest-phone";
import { getInquiryPrefill } from "@/lib/inquiry-prefill";
import { todayISO } from "@/lib/plix";

const TIMES = ["Any time", "Morning (9 AM – 12 PM)", "Afternoon (12 – 4 PM)", "Evening (4 – 8 PM)"];
const GUEST_OPTIONS = Array.from({ length: 30 }, (_, i) => i + 1);
const emptyForm = {
  checkIn: "",
  checkOut: "",
  guests: "2",
  name: "",
  cc: "91",
  number: "",
  // optional, behind the toggle
  note: "",
  email: "",
  promoCode: "",
  preferredTime: TIMES[0]!,
};

const addDay = (iso: string) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

/** The inquiry / callback form (saves a website lead + WhatsApp alert via
 * /api/callback-request). Only dates, guests, name and mobile are shown up
 * front; the rest sits behind "+ Add special request or email". On a property
 * page the dates and guests come from the availability picker. `context`
 * (e.g. the property or offer) is sent along with the inquiry. */
export function CallbackDialog({
  open,
  onOpenChange,
  context,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  context?: string | undefined;
}) {
  const [form, setForm] = useState(emptyForm);
  const [more, setMore] = useState(false);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const input =
    "mt-1 w-full rounded-xl border border-input bg-background px-3.5 py-2.5 text-base font-normal outline-none focus:ring-2 focus:ring-ring/40 sm:text-sm min-h-[44px]";
  const set = <K extends keyof typeof emptyForm>(k: K, v: (typeof emptyForm)[K]) => setForm((f) => ({ ...f, [k]: v }));

  useEffect(() => {
    if (open) {
      // Every callback / offer-claim CTA on the site opens this dialog.
      trackEvent("whatsapp_lead_click", {
        property_slug: currentPropertySlugFromPath(),
        lead_type: context?.startsWith("Offer enquiry") ? "offer_claim" : "callback_request",
        ...(context?.startsWith("Offer enquiry") ? { offer: context.slice("Offer enquiry: ".length) } : {}),
      });
      setSent(false);
      setError("");
      const prefill = getInquiryPrefill();
      if (prefill) {
        setForm((f) => ({
          ...f,
          checkIn: prefill.checkIn || f.checkIn,
          checkOut: prefill.checkOut || f.checkOut,
          guests: prefill.guests ? String(prefill.guests) : f.guests,
        }));
      }
    }
  }, [open, context]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const phone = validateGuestPhone(form.cc, form.number);
    if (!phone.ok) return setError(phone.error);
    if (form.checkIn && form.checkOut && form.checkOut <= form.checkIn) return setError("Check-out must be after check-in.");
    setError("");
    setSending(true);
    // The endpoint's contract is name / phone / preferredTime / note: the
    // trip details travel in the note (so they show in the email and the
    // Leads alert) and as extra fields kept in the lead's details.
    const note = [
      context,
      form.checkIn || form.checkOut ? `Dates: ${form.checkIn || "?"} → ${form.checkOut || "?"}` : null,
      `Guests: ${form.guests}`,
      form.email.trim() ? `Email: ${form.email.trim()}` : null,
      form.promoCode.trim() ? `Promo code: ${form.promoCode.trim()}` : null,
      form.note.trim() ? `Request: ${form.note.trim()}` : null,
    ]
      .filter(Boolean)
      .join("\n")
      .slice(0, 1000);
    try {
      const res = await fetch("/api/callback-request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.name.trim(),
          phone: phone.phone,
          preferredTime: form.preferredTime,
          note,
          checkIn: form.checkIn || null,
          checkOut: form.checkOut || null,
          guests: Number(form.guests),
          email: form.email.trim() || null,
          promoCode: form.promoCode.trim() || null,
          context: context ?? null,
        }),
      });
      const result = (await res.json()) as { success: boolean; reason?: string };
      if (result.success) {
        const slug = currentPropertySlugFromPath();
        trackFunnelEvent("submit_enquiry", { ...(slug ? { property_slug: slug } : {}), location: context?.startsWith("Offer enquiry") ? "offer" : "inquiry_form" });
        setSent(true);
        setForm(emptyForm);
        setMore(false);
      } else {
        toast.error(result.reason ?? "Could not send your request. Please try again.");
      }
    } catch {
      toast.error(`Could not send your request. Please call us on ${SITE_PHONE_1}.`);
    } finally {
      setSending(false);
    }
  }

  return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-serif text-2xl font-normal text-navy">Send an inquiry</DialogTitle>
            <DialogDescription>Our Goa concierge will call or WhatsApp you back, usually within minutes.</DialogDescription>
          </DialogHeader>
          {sent ? (
            <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
              <CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
              <p>Thanks! Our team will call you back shortly.</p>
            </div>
          ) : (
            <form onSubmit={(e) => void handleSubmit(e)} className="grid gap-3">
              <div className="grid grid-cols-2 gap-2">
                <label className="block text-sm font-medium">
                  Check-in
                  <input
                    type="date"
                    value={form.checkIn}
                    min={todayISO()}
                    onChange={(e) => {
                      const v = e.target.value;
                      setForm((f) => ({ ...f, checkIn: v, checkOut: f.checkOut && v && f.checkOut <= v ? addDay(v) : f.checkOut }));
                    }}
                    className={input}
                  />
                </label>
                <label className="block text-sm font-medium">
                  Check-out
                  <input type="date" value={form.checkOut} min={form.checkIn ? addDay(form.checkIn) : todayISO(1)} onChange={(e) => set("checkOut", e.target.value)} className={input} />
                </label>
              </div>
              <div className="grid grid-cols-[5.5rem_1fr] gap-2">
                <label className="block text-sm font-medium">
                  Guests
                  <select value={form.guests} onChange={(e) => set("guests", e.target.value)} className={input}>
                    {GUEST_OPTIONS.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-sm font-medium">
                  Your name *
                  <input required value={form.name} onChange={(e) => set("name", e.target.value)} className={input} autoComplete="name" />
                </label>
              </div>
              <div className="text-sm font-medium">
                Mobile / WhatsApp *
                <PhoneField countryCode={form.cc} number={form.number} onCountryCode={(v) => set("cc", v)} onNumber={(v) => set("number", v)} className="mt-1" inputClassName={input.replace("mt-1 ", "")} />
              </div>

              {more ? (
                <div className="grid gap-3 rounded-xl border border-border bg-muted/30 p-3">
                  <label className="block text-sm font-medium">
                    Special request
                    <textarea rows={2} value={form.note} onChange={(e) => set("note", e.target.value)} className={input} placeholder="Occasion, early check-in, preferred area…" />
                  </label>
                  <label className="block text-sm font-medium">
                    Email
                    <input type="email" value={form.email} onChange={(e) => set("email", e.target.value)} className={input} autoComplete="email" />
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block text-sm font-medium">
                      Promo code
                      <input value={form.promoCode} onChange={(e) => set("promoCode", e.target.value.toUpperCase())} className={input} autoComplete="off" />
                    </label>
                    <label className="block text-sm font-medium">
                      Best time to call
                      <select value={form.preferredTime} onChange={(e) => set("preferredTime", e.target.value)} className={input}>
                        {TIMES.map((t) => (
                          <option key={t}>{t}</option>
                        ))}
                      </select>
                    </label>
                  </div>
                </div>
              ) : (
                <button type="button" onClick={() => setMore(true)} className="inline-flex items-center gap-1 justify-self-start text-xs font-medium text-muted-foreground hover:text-foreground">
                  <Plus className="size-3.5" aria-hidden />
                  Add special request or email (optional)
                </button>
              )}

              {error && <p className="text-xs text-red-600">{error}</p>}
              <button
                type="submit"
                disabled={sending}
                className="rounded-full bg-navy px-6 py-3 text-sm font-semibold text-navy-foreground shadow-soft transition-transform hover:scale-[1.02] disabled:opacity-60"
              >
                {sending ? "Sending…" : "Submit Inquiry"}
              </button>
            </form>
          )}
        </DialogContent>
      </Dialog>
  );
}

// Strip under the homepage search bar: "we're here to help" + a callback form.
export function RequestCallbackStrip({ dark = false }: { dark?: boolean } = {}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div
        className={`mt-3 flex flex-col items-start justify-between gap-2 rounded-2xl px-5 py-3.5 sm:flex-row sm:items-center ${
          dark ? "border border-white/10 bg-white/[0.05]" : "bg-gradient-to-r from-[#fbf3ea] to-[#f6e3e0] shadow-soft"
        }`}
      >
        <p className={`text-sm ${dark ? "text-white/80" : "text-navy"}`}>Finding your ideal vacation spot should be easy, we're here to help!</p>
        <button
          type="button"
          onClick={() => {
            setOpen(true);
          }}
          className={`inline-flex shrink-0 items-center gap-2 text-sm font-semibold underline underline-offset-4 hover:opacity-80 ${dark ? "text-[#C99E57]" : "text-primary"}`}
        >
          <PhoneCall className="size-4" aria-hidden />
          Request Callback
        </button>
      </div>

      <CallbackDialog open={open} onOpenChange={setOpen} />
    </>
  );
}
