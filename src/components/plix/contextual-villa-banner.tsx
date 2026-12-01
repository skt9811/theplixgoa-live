// In-article villa cards for the top-traffic blog guides: 2–3 hand-picked
// stays near what the post is about, placed right after the intro and again
// before the conclusion (see BlogArticleBody). Real properties from the live
// list only — photo, size and area come from the property itself.
import { Link } from "@tanstack/react-router";
import { ArrowRight, MapPin, Phone } from "lucide-react";
import { SmartImage } from "@/components/plix/smart-image";
import { CONCIERGE_PHONE, CONCIERGE_TEL } from "@/lib/concierge";
import { trackFunnelEvent } from "@/lib/gtag";
import { trackLeadClick } from "@/lib/lead-tracker";
import { resolveImages, type Property } from "@/lib/plix";
import { isMultiRoomProperty } from "@/lib/rates";

const NIGHTLIFE = ["harbor-court", "casa-marina", "casa-meadows"];
const GROUPS = ["vivenda-chico", "casa-meadows", "the-plix-resort-morjim"];
const MORJIM = ["the-plix-resort-morjim", "morjim-pride"];

/** Blog slug → the stays featured in it. */
export const CONTEXTUAL_VILLAS: Record<string, string[]> = {
  // Anjuna / Vagator / Sunburn / nightlife
  "top-7-sunset-clubs-beach-shacks-anjuna-vagator": NIGHTLIFE,
  "vagator-vs-anjuna-vs-morjim-which-north-goa-neighborhood-suits-you-best": NIGHTLIFE,
  "anjuna-night-market-a-complete-visitors-guide": NIGHTLIFE,
  "sunburn-festival-goa-2026-dates-venue-stay-guide": NIGHTLIFE,
  "top-organic-breakfast-brunch-cafes-vagator-anjuna": NIGHTLIFE,
  // New Year 2027 / Christmas / large groups
  "goa-new-year-party-2027-clubs-tickets-where-to-stay": GROUPS,
  "christmas-new-year-2026-27-goa-parties-events-private-villas": GROUPS,
  "large-group-villas-morjim-beach-20-guests": GROUPS,
  // Morjim / quiet beaches / turtle nesting
  "morjim-turtle-nesting-season-traveler-guide": MORJIM,
  "quiet-beaches-north-goa-ashwem-mandrem-morjim": MORJIM,
};

export function contextualVillasFor(slug: string, properties: Property[]): Property[] {
  return (CONTEXTUAL_VILLAS[slug] ?? [])
    .map((s) => properties.find((p) => p.slug === s))
    .filter((p): p is Property => Boolean(p));
}

function size(p: Property): string {
  if (isMultiRoomProperty(p.slug)) return `${p.bedrooms} rooms`;
  return `${p.bedrooms}BR private villa`;
}

export function ContextualVillaBanner({
  properties,
  placement,
  postSlug,
}: {
  properties: Property[];
  placement: "intro" | "conclusion";
  postSlug: string;
}) {
  if (properties.length === 0) return null;
  const ctaLocation = `blog_villa_banner_${placement}`;
  const callTap = () => {
    trackFunnelEvent("click_call", { location: ctaLocation });
    trackLeadClick({ channel: "call", intent: "guest_booking", propertySlug: null, ctaLocation });
  };
  return (
    <aside
      className="not-prose my-10 rounded-2xl border border-[#E2DED3] bg-[#F7F5F0] p-5 sm:p-6"
      aria-label="Plix stays near this guide"
      data-post={postSlug}
    >
      <span className="block text-[11px] font-semibold uppercase tracking-[0.18em] text-[#7A7F70]">
        {placement === "intro" ? "Stay close to it all" : "Make it a stay"}
      </span>
      <span className="mt-1 block font-serif text-xl leading-snug text-[#2F3E34]">
        {placement === "intro" ? "Plix stays near the places in this guide" : "Book direct with The Plix, zero OTA fees"}
      </span>
      <div className={`mt-4 grid gap-3 ${properties.length >= 3 ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
        {properties.map((p) => {
          const [photo] = resolveImages(p.image_keys);
          return (
            <Link
              key={p.slug}
              to="/properties/$slug"
              params={{ slug: p.slug }}
              className="group flex flex-col overflow-hidden rounded-xl border border-[#E2DED3] bg-white transition-colors hover:border-[#2F3E34]/40"
            >
              {photo && (
                <SmartImage
                  src={photo}
                  alt={`${p.name}, ${p.location}`}
                  loading="lazy"
                  width={480}
                  height={300}
                  className="!m-0 aspect-[16/10] w-full !rounded-none object-cover"
                />
              )}
              <span className="flex flex-1 flex-col p-3.5">
                <span className="flex items-center gap-1 text-[11px] font-medium uppercase tracking-wide text-[#7A7F70]">
                  <MapPin className="size-3" aria-hidden />
                  {p.location}
                </span>
                <span className="mt-0.5 font-semibold text-[#2F3E34]">{p.name}</span>
                <span className="text-xs text-[#6B7360]">
                  {size(p)} · up to {p.max_guests} guests
                </span>
                <span className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-[#2F3E34] group-hover:underline">
                  View Villa <ArrowRight className="size-3.5" aria-hidden />
                </span>
              </span>
            </Link>
          );
        })}
      </div>
      <a
        href={CONCIERGE_TEL}
        onClick={callTap}
        className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-[#2F3E34] underline-offset-4 hover:underline"
      >
        <Phone className="size-3.5" aria-hidden />
        Call Concierge · <span className="whitespace-nowrap">{CONCIERGE_PHONE}</span>
      </a>
    </aside>
  );
}
