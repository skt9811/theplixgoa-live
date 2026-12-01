// The concierge call CTA (+91-9009800809) in its four placements. Every
// variant is a plain tel: link that also logs the tap (GA funnel + lead
// tracker, which starts the dialer check and the callback sheet).
import { ArrowRight, Phone } from "lucide-react";
import { CONCIERGE_PHONE, CONCIERGE_TEL, conciergeCopy } from "@/lib/concierge";
import { trackFunnelEvent } from "@/lib/gtag";
import { trackLeadClick } from "@/lib/lead-tracker";

type Variant = "ribbon" | "ribbon-dark" | "card" | "card-dark" | "sidebar" | "sticky";

function track(ctaLocation: string, propertySlug?: string | null) {
  trackFunnelEvent("click_call", { ...(propertySlug ? { property_slug: propertySlug } : {}), location: ctaLocation });
  trackLeadClick({ channel: "call", intent: "guest_booking", propertySlug: propertySlug ?? null, ctaLocation });
}

/** Soft live dot: the desk is staffed. */
function LiveDot({ className = "" }: { className?: string }) {
  return (
    <span className={`relative inline-flex size-1.5 shrink-0 ${className}`} aria-hidden>
      <span className="absolute inset-0 animate-ping rounded-full bg-[#8A9A6B] opacity-60 motion-reduce:hidden" />
      <span className="relative size-1.5 rounded-full bg-[#7C8B5A]" />
    </span>
  );
}

export function DirectConciergeCall({
  variant,
  propertySlug,
  propertyName,
  className = "",
}: {
  variant: Variant;
  propertySlug?: string | null;
  propertyName?: string;
  className?: string;
}) {
  const copy = conciergeCopy();
  const label = `Call The Plix concierge on ${CONCIERGE_PHONE}${propertyName ? ` about ${propertyName}` : ""}`;

  if (variant === "ribbon" || variant === "ribbon-dark") {
    const dark = variant === "ribbon-dark";
    return (
      <div
        className={`flex items-center justify-center gap-2 px-4 py-1.5 text-[11px] tracking-[0.08em] sm:text-xs ${
          dark ? "text-white/75" : "border-b border-[#E4E0D3] bg-[#F7F4EC] text-[#5B6150]"
        } ${className}`}
      >
        <LiveDot />
        <span className="truncate">
          <span className="hidden sm:inline">{copy.desk} · </span>
          <span className="sm:hidden">{copy.short} · </span>
          Call{" "}
          <a
            href={CONCIERGE_TEL}
            onClick={() => track(dark ? "home_ribbon" : "top_ribbon")}
            aria-label={label}
            className={`font-semibold underline-offset-4 hover:underline ${dark ? "text-white" : "text-[#3F4733]"}`}
          >
            {CONCIERGE_PHONE}
          </a>
          <span className="hidden md:inline"> {copy.line}</span>
        </span>
      </div>
    );
  }

  if (variant === "card" || variant === "card-dark") {
    const dark = variant === "card-dark";
    return (
      <a
        href={CONCIERGE_TEL}
        onClick={() => track("property_card", propertySlug)}
        aria-label={label}
        // z-10: sits above the card's stretched title link.
        className={`relative z-10 flex items-center justify-between gap-2 border-t px-4 py-2.5 text-[11px] tracking-wide transition-colors sm:px-5 ${
          dark
            ? "border-white/10 bg-white/[0.03] text-[#C9D3B5] hover:bg-white/[0.07]"
            : "border-[#E1E5D8] bg-[#F3F5EE] text-[#4F5B3F] hover:bg-[#EAEEE2]"
        } ${className}`}
      >
        <span className="flex min-w-0 items-center gap-2">
          <LiveDot />
          <span className="truncate">{copy.card}</span>
        </span>
        <ArrowRight className="size-3.5 shrink-0" aria-hidden />
      </a>
    );
  }

  if (variant === "sidebar") {
    return (
      <a
        href={CONCIERGE_TEL}
        onClick={() => track("booking_sidebar", propertySlug)}
        aria-label={label}
        className={`mt-2.5 flex w-full flex-col items-center justify-center rounded-xl border border-[#CDD3C2] bg-[#F7F8F3] px-4 py-3 text-center transition-colors hover:border-[#9DA88A] hover:bg-[#F0F3E9] ${className}`}
      >
        <span className="flex items-center gap-2 text-sm font-semibold text-[#3F4733]">
          <Phone className="size-4 shrink-0" aria-hidden />
          {copy.sidebar}
        </span>
        <span className="mt-0.5 whitespace-nowrap text-sm font-medium tracking-wide text-[#3F4733]">{CONCIERGE_PHONE}</span>
        <span className="mt-1 text-[11px] tracking-wide text-[#6B7360]">Zero OTA service fees · Priority date hold</span>
      </a>
    );
  }

  // sticky: the call half of the mobile booking bar's split CTA
  return (
    <a
      href={CONCIERGE_TEL}
      onClick={() => track("sticky_bar", propertySlug)}
      aria-label={label}
      className={`flex items-center gap-1.5 rounded-l-full border border-r-0 border-[#CDD3C2] bg-[#F7F8F3] py-2 pl-3 pr-2.5 text-[#3F4733] transition-transform active:scale-95 ${className}`}
    >
      <Phone className="size-4 shrink-0" aria-hidden />
      <span className="flex flex-col text-left leading-tight">
        <span className="text-[11px] font-semibold">Call Concierge</span>
        <span className="text-[10px] text-[#6B7360]">{CONCIERGE_PHONE.replace("+91-", "")}</span>
      </span>
    </a>
  );
}
