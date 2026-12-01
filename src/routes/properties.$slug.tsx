import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { CONCIERGE_TEL } from "@/lib/concierge";
import { DirectConciergeCall } from "@/components/plix/direct-concierge-call";
import { useSuspenseQuery } from "@tanstack/react-query";
import {
  FileText,
  Footprints,
  Loader as Loader2,
  MapPin,
  MessageCircle,
  Phone,
  Tag,
} from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { PropertyAirportFares } from "@/components/plix/property-airport-fares";
import { PropertyExploreMore } from "@/components/plix/property-explore-more";
import { PropertyReviewsSection } from "@/components/plix/property-reviews-section";
import { PROPERTY_REVIEWS } from "@/lib/property-reviews-data";
import { PropertyHeroGallery } from "@/components/plix/property-hero-gallery";
import { PropertyKeyFacts } from "@/components/plix/property-key-facts";
import { locationSlug, postMentionsLocation } from "@/lib/locations";
import { blogSummariesQuery } from "@/lib/blog";
import { PropertySubNav, SUB_NAV_HEIGHT } from "@/components/plix/property-sub-nav";
import { PropertyQuickFacts } from "@/components/plix/property-quick-facts";
import { PropertyRefundTimeline } from "@/components/plix/property-refund-timeline";
import { PropertyFaq } from "@/components/plix/property-faq";
import {
  PropertyAmenitiesGrid,
  PropertyConnectBanner,
  PropertyExperienceCards,
  PropertyPlixExperience,
  PropertySpaces,
  SidebarHostButtons,
} from "@/components/plix/property-sections";
import { PropertyTrustStrip } from "@/components/plix/property-trust-strip";
import { PropertyRatingBadge } from "@/components/plix/property-rating-badge";
import { PropertyAlsoListed } from "@/components/plix/property-also-listed";
import { PropertyHostBlock } from "@/components/plix/property-host-block";
import { PropertyConciergeWidget } from "@/components/plix/property-concierge-widget";
import { PropertyCheckinRulesCard } from "@/components/plix/property-checkin-rules-card";
import { useStickyHeaderOffset } from "@/lib/use-sticky-header-offset";

const CheckoutModal = lazy(() =>
  import("@/components/plix/checkout-modal").then((m) => ({ default: m.CheckoutModal })),
);
import { loadRazorpayScript } from "@/lib/booking";
import { validateCoupon, type CouponValidationResult } from "@/lib/coupons";
import { propertyQuery, reviewsQuery } from "@/lib/plix-queries";
import { formatINR, gstLabel, nightsBetween, resolveImages, todayISO, PROPERTIES } from "@/lib/plix";
import {
  defaultGuestsForProperty,
  eachNight,
  extraGuestRate,
  fetchBlockedDates,
  fetchRateOverrides,
  GUESTS_PER_ROOM,
  hasBlockedOverlap,
  hasExtraGuestPricing,
  isMultiRoomProperty,
  maxGuestsForRooms,
  maxRoomsForProperty,
  quoteWithDiscount,
  scalesPriceByRooms,
  type RateOverride,
} from "@/lib/rates";
import { computeAvailableRooms, hasInsufficientRooms, type NightlyAvailability } from "@/lib/inventory";
import {
  SITE_URL,
  SITE_NAME,
  EDGE_CACHE_CONTROL,
  SITE_PHONE_1,
  PROPERTY_STREET_ADDRESSES,
  ENCLAVE_ENTITIES,
  LOCATION_POSTAL_CODES,
  canonicalUrl,
  propertySeoTitle,
  propertySeoDescription,
  propertyTagline,
  propertyIntroParagraph,
  propertySearchVariantSentence,
  propertyOgImage,
  vacationRentalJsonLd,
  breadcrumbJsonLd,
  faqPageJsonLd,
  jsonLdScript,
  whatsappLink,
} from "@/lib/seo";
import { buildPropertyFaqs } from "@/lib/property-faqs";
import { currentPropertySlugFromPath, trackEvent, trackFunnelEvent } from "@/lib/gtag";
import { trackLeadClick } from "@/lib/lead-tracker";
import { setInquiryPrefill } from "@/lib/inquiry-prefill";

function addDaysISO(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

type PropertySearch = {
  checkIn?: string | undefined;
  checkOut?: string | undefined;
  guests?: number | undefined;
  rooms?: number | undefined;
};

// These three resorts get an extra, jump-linked Photos section (id="photos")
// near the top of the page, in addition to the existing hero teaser
// (id="photo-gallery") and lower-page gallery (id="spaces") every property
// already has — business request to surface the full photo set higher up
// for these specifically (Harbor Court added after Search Console showed
// impressions without clicks).

export const Route = createFileRoute("/properties/$slug")({
  validateSearch: (search: Record<string, unknown>): PropertySearch => ({
    checkIn: typeof search["checkIn"] === "string" ? search["checkIn"] : undefined,
    checkOut: typeof search["checkOut"] === "string" ? search["checkOut"] : undefined,
    guests: search["guests"] ? Number(search["guests"]) : undefined,
    rooms: search["rooms"] ? Number(search["rooms"]) : undefined,
  }),
  loader: async ({ context, params }) => {
    const property = await context.queryClient.ensureQueryData(propertyQuery(params.slug));
    if (!property) throw notFound();
    const reviews = await context.queryClient.ensureQueryData(reviewsQuery);
    // Prefetched, not read here — the component reads it via useSuspenseQuery
    // (same pattern as locations.$slug.tsx) to build the Phase 3 "Nearby"
    // section's 2-3 relevant blog-guide links.
    await context.queryClient.ensureQueryData(blogSummariesQuery);
    const propertyReviews = reviews.filter((r) => r.property_id === property.id);
    return {
      name: property.name,
      slug: property.slug,
      location: property.location,
      tagline: property.tagline,
      seo_keywords: property.seo_keywords,
      reviews: propertyReviews.map((r) => ({
        id: r.id,
        guest_name: r.guest_name,
        rating: r.rating,
        comment: r.comment,
        guest_city: r.guest_city,
      })),
    };
  },
  head: ({ loaderData }) => {
    if (!loaderData) {
      return {
        meta: [{ title: "Stay unavailable — The Plix Goa" }, { name: "robots", content: "noindex" }],
      };
    }
    const property = PROPERTIES.find((p) => p.slug === loaderData.slug);
    const p = property ?? null;
    const title = p
      ? propertySeoTitle(p)
      : `${loaderData.name}, ${loaderData.location} — The Plix Goa`;
    const description = p
      ? propertySeoDescription(p)
      : `Book ${loaderData.name} in ${loaderData.location}, Goa direct with The Plix Goa. Best price guaranteed, zero commission.`;
    const slug = p?.slug ?? loaderData.slug ?? "";
    const ogImage = p ? propertyOgImage(p) : `${SITE_URL}/og-home.jpg`;
    // Three standalone JSON-LD blocks, each in its own <script> — not
    // @graph-combined. __root.tsx only renders WebSite globally; the full
    // brand schema renders on the homepage only (index.tsx) — this page's
    // property entity references it back with a plain `brand` string (see
    // vacationRentalJsonLd) rather than duplicating it. Four scripts total
    // per property page: this one's three + root's WebSite one. The FAQ
    // schema's questions/answers come from buildPropertyFaqs — the exact
    // same source the rendered accordion further down the page reads from,
    // so the structured data can never claim something the visible page
    // doesn't actually say.
    const scripts = p
      ? [
          {
            type: "application/ld+json",
            id: "property-jsonld",
            children: jsonLdScript(vacationRentalJsonLd(p, loaderData.reviews)),
          },
          {
            type: "application/ld+json",
            id: "property-breadcrumb-jsonld",
            children: jsonLdScript(
              breadcrumbJsonLd([
                { name: "Home", url: "/" },
                { name: "Stays", url: "/stays" },
                { name: p.location, url: `/locations/${locationSlug(p.location)}` },
                { name: p.name, url: `/properties/${p.slug}` },
              ]),
            ),
          },
          {
            type: "application/ld+json",
            id: "property-faq-jsonld",
            children: jsonLdScript(faqPageJsonLd(buildPropertyFaqs(p))),
          },
        ]
      : [];
    // Google has ignored the keywords meta tag for over a decade — never
    // emitted (removed entirely per the brand-search brief, not just left
    // empty for unkeyworded properties the way the old spread-conditional did).
    const imageAlt = `${p ? p.name : loaderData.name} — official photo, ${p ? p.location : loaderData.location}, Goa`;
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { name: "robots", content: "index, follow, max-image-preview:large, max-snippet:-1" },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "website" },
        { property: "og:url", content: canonicalUrl(`/properties/${slug}`) },
        { property: "og:site_name", content: SITE_NAME },
        { property: "og:image", content: ogImage },
        { property: "og:image:alt", content: imageAlt },
        { property: "og:locale", content: "en_IN" },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: title },
        { name: "twitter:description", content: description },
        { name: "twitter:image", content: ogImage },
        { name: "twitter:image:alt", content: imageAlt },
      ],
      links: [{ rel: "canonical", href: canonicalUrl(`/properties/${slug}`) }],
      scripts,
    };
  },
  // Only a found property is cached at the edge — a 404 (unknown slug) or an
  // error page must never be what the edge serves for the next hour. Live
  // rates and blocked dates are fetched client-side, so a cached page only
  // ever holds the static listing + base price.
  headers: ({ loaderData }) => (loaderData ? { "Cache-Control": EDGE_CACHE_CONTROL } : undefined),
  errorComponent: () => <Fallback title="This stay didn't load" />,
  notFoundComponent: () => <Fallback title="We couldn't find that stay" />,
  component: PropertyDetail,
});

function Fallback({ title }: { title: string }) {
  return (
    <div className="mx-auto max-w-xl px-4 py-24 text-center">
      <h1 className="text-2xl font-semibold text-navy">{title}</h1>
      <Link
        to="/stays"
        className="mt-6 inline-block rounded-full bg-navy px-6 py-3 text-sm font-semibold text-navy-foreground"
      >
        Browse all stays
      </Link>
    </div>
  );
}

function PropertyDetail() {
  const { slug } = Route.useParams();
  const urlSearch = Route.useSearch();
  const { data: property } = useSuspenseQuery(propertyQuery(slug));
  // Summaries only (no post bodies or base64 covers): the full list was a
  // 5.4 MB request on every page, just to pick related posts by title/excerpt.
  const { data: blogPosts } = useSuspenseQuery(blogSummariesQuery);
  const [checkIn, setCheckIn] = useState(urlSearch.checkIn ?? todayISO(3));
  const [checkOut, setCheckOut] = useState(urlSearch.checkOut ?? todayISO(5));
  // checkIn/checkOut are pre-filled with placeholder dates (today+3/+5) so the
  // widget has something to compute with before the guest picks real ones —
  // but that silently produced a specific, confident-looking total ("2 nights
  // – ₹19,000 + GST = ₹19,950") for dates nobody chose. This tracks whether
  // the guest has actually touched a date field (or arrived with dates
  // already in the URL, e.g. from a search results page), without changing
  // nights/subtotal/taxes/total themselves at all — only which of the two
  // blocks below renders.
  // Prices are shown only once the guest has chosen BOTH dates (or arrived
  // with both in the URL), Booking.com-style: no static rate beforehand.
  const [checkInChosen, setCheckInChosen] = useState(Boolean(urlSearch.checkIn));
  const [checkOutChosen, setCheckOutChosen] = useState(Boolean(urlSearch.checkOut));
  const datesChosen = checkInChosen && checkOutChosen;
  // The phone booking bar is ~4.5rem tall: lift the site's floating buttons
  // (WhatsApp, back-to-top, Plix AI) above it, same handshake as the blog bar.
  useEffect(() => {
    document.documentElement.style.setProperty("--sticky-cta-h", "4.75rem");
    document.documentElement.dataset["propertyPage"] = "1";
    return () => {
      document.documentElement.style.removeProperty("--sticky-cta-h");
      delete document.documentElement.dataset["propertyPage"];
    };
  }, []);
  // Arriving from a card's "Select Dates" (…#book): open on the date picker.
  useEffect(() => {
    if (window.location.hash !== "#book") return;
    const t = window.setTimeout(() => document.getElementById("book-check-in")?.focus({ preventScroll: true }), 300);
    return () => window.clearTimeout(t);
  }, []);
  const [guests, setGuests] = useState(urlSearch.guests ?? 2);
  const [rooms, setRooms] = useState(urlSearch.rooms ?? 1);
  // The inquiry form (CallbackDialog) opens pre-filled with whatever the
  // guest has picked here; placeholder dates are never passed on.
  useEffect(() => {
    setInquiryPrefill({ checkIn: checkInChosen ? checkIn : "", checkOut: checkOutChosen ? checkOut : "", guests });
    return () => setInquiryPrefill(null);
  }, [checkIn, checkOut, checkInChosen, checkOutChosen, guests]);
  // Only meaningful for a property where scalesPriceByRooms is true
  // (Vivenda Chico) — every other property ignores this entirely.
  const [bookingMode, setBookingMode] = useState<"rooms" | "whole">("rooms");
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [rateOverrides, setRateOverrides] = useState<RateOverride>({});
  const [blockedDates, setBlockedDates] = useState<Set<string>>(new Set());
  const [availability, setAvailability] = useState<NightlyAvailability>({});
  const [guestError, setGuestError] = useState("");
  const [couponInput, setCouponInput] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState<CouponValidationResult | null>(null);
  const [couponChecking, setCouponChecking] = useState(false);
  // Dedupes check_availability so it fires once per distinct date range, not
  // on every re-render while blockedDates/availability are still settling.
  const lastAvailabilityEventRef = useRef<string | null>(null);

  const isMultiRoom = isMultiRoomProperty(property?.id ?? "");
  const maxRooms = property ? maxRoomsForProperty(property.id) : 1;
  // Vivenda Chico only — lets a guest book the entire bungalow as one unit
  // instead of picking individual rooms. Deliberately its own check, not
  // scalesPriceByRooms(property.id): that flag now covers every multi-room
  // property (room count multiplies the price for all of them), but
  // "book the entire bungalow" as a single bookable unit is still a
  // Vivenda-Chico-specific concept — Harbor Court/Morjim Pride/The Plix
  // Resort - Morjim guests pick a room count, they don't "book the whole
  // resort" as one toggle.
  const canBookWhole = property?.id === "vivenda-chico";
  const effectiveMaxGuests = isMultiRoom
    ? maxGuestsForRooms(rooms, property?.max_guests ?? 1)
    : property?.max_guests ?? 1;

  const images = property ? resolveImages(property.image_keys) : [];
  const nights = property ? nightsBetween(checkIn, checkOut) : 0;
  const nightsList = nights > 0 ? eachNight(checkIn, checkOut) : [];
  // Every multi-room property's rate is per room — see scalesPriceByRooms.
  const roomPriceMultiplier = property && scalesPriceByRooms(property.id) ? rooms : 1;
  // Extra-guest surcharge — see hasExtraGuestPricing/defaultGuestsForProperty
  // in rates.ts for exactly which properties this applies to and why. Folded
  // into each night's rate (not a separate untaxed line item) so it flows
  // through quoteWithDiscount's existing GST-slab logic the same way the
  // base room rate does — still genuine room/stay revenue, taxed the same.
  const defaultGuests = property ? defaultGuestsForProperty(property.id, property.bedrooms) : 0;
  const extraGuestPricingApplies = Boolean(property && hasExtraGuestPricing(property.id, property.bedrooms));
  const extraGuests = extraGuestPricingApplies ? Math.max(0, guests - defaultGuests) : 0;
  const extraGuestChargePerNight = property ? extraGuests * extraGuestRate(property.id) : 0;
  const nightlyRates = property
    ? nightsList.map((n) => (rateOverrides[n] ?? property.base_price) * roomPriceMultiplier + extraGuestChargePerNight)
    : [];
  const couponDiscount = appliedCoupon?.valid ? appliedCoupon.discountAmount : 0;
  const {
    subtotal,
    discountAmount,
    taxes,
    total,
    rate: gstRate,
  } = quoteWithDiscount(nightlyRates, property?.bedrooms ?? 1, couponDiscount);
  const hasCustomRate = nightsList.some((n) => rateOverrides[n] !== undefined);
  const insufficientRooms = isMultiRoom ? hasInsufficientRooms(availability, rooms) : false;
  // Only for dates the guest actually picked — the hidden placeholder dates
  // (today+3/+5) must never show an "unavailable" error.
  const datesBlocked = datesChosen && (hasBlockedOverlap(blockedDates, checkIn, checkOut) || insufficientRooms);
  const allPropertyReviews = property
    ? PROPERTY_REVIEWS.filter((r) => r.property_id === property.id)
    : [];
  const avgRating =
    allPropertyReviews.length > 0
      ? allPropertyReviews.reduce((sum, r) => sum + r.rating, 0) / allPropertyReviews.length
      : null;
  // Substring/case-insensitive — amenity_tags now carries varied real-world
  // wording ("Breakfast in Room", "Full Kitchen (...)") rather than a fixed
  // set of exact labels, so an exact-string .includes() would silently miss
  // most of it.
  const hasRestaurant = property?.amenity_tags.some((t) => t.toLowerCase().includes("restaurant")) ?? false;
  const hasBreakfast = property?.amenity_tags.some((t) => t.toLowerCase().includes("breakfast")) ?? false;
  const roomsLabel = isMultiRoom ? "Rooms" : "Bedrooms";
  const roomsCount = property ? (isMultiRoom ? property.total_inventory : property.bedrooms) : 0;

  // Docks the booking sidebar directly beneath the site header + sub-nav,
  // measured live rather than guessed, so it never overlaps either sticky bar.
  const headerOffset = useStickyHeaderOffset();
  const asideTop = headerOffset + SUB_NAV_HEIGHT + 16;

  async function handleApplyCoupon() {
    setCouponChecking(true);
    const result = await validateCoupon(couponInput, subtotal);
    setCouponChecking(false);
    setAppliedCoupon(result);
    if (result.valid) {
      toast.success(`✓ Applied ${formatINR(result.discountAmount)} discount`);
    } else {
      toast.error(result.error);
    }
  }

  function handleRemoveCoupon() {
    setAppliedCoupon(null);
    setCouponInput("");
  }

  // Razorpay's checkout script (~0.7 MB) loads once the guest has picked
  // both dates — real booking intent — instead of on every page view, so it
  // no longer competes with the page's first paint. openRazorpayCheckout
  // still awaits it, so a fast click can't outrun the download.
  useEffect(() => {
    if (datesChosen) void loadRazorpayScript();
  }, [datesChosen]);

  useEffect(() => {
    if (!property) return;
    trackFunnelEvent("view_property", { property_slug: property.slug });
    // Deliberately scoped to the property identity only (not checkIn/checkOut
    // etc.) — this should fire once per page load/property, not on every
    // widget interaction.
  }, [property?.slug]);

  // "Reviews section reached" — PropertyReviewsSection renders nothing (and
  // never mounts <section id="guest-reviews">) when the property has zero
  // reviews, so the observer simply never finds a target to fire on; no
  // separate has-reviews check needed here.
  useEffect(() => {
    if (!property) return;
    const target = document.getElementById("guest-reviews");
    if (!target) return;
    let fired = false;
    const observer = new IntersectionObserver(
      (entries) => {
        if (fired) return;
        if (entries.some((e) => e.isIntersecting)) {
          fired = true;
          trackFunnelEvent("view_reviews", { property_slug: property.slug });
          observer.disconnect();
        }
      },
      { threshold: 0.5 },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [property?.slug]);

  // Booking the entire bungalow always reserves all of its rooms — keeps
  // `rooms` (and therefore price + availability + guest cap, all derived
  // from it) in sync whenever the guest switches modes or the property
  // itself loads in already set to "whole".
  useEffect(() => {
    if (!property || !canBookWhole) return;
    if (bookingMode === "whole" && rooms !== property.total_inventory) {
      setRooms(property.total_inventory);
      setGuestError("");
    }
  }, [bookingMode, property, canBookWhole, rooms]);

  const loadRatesAndAvailability = useCallback(() => {
    if (!property || nights === 0) return;
    const nightsListInner = eachNight(checkIn, checkOut);
    if (nightsListInner.length === 0) return;
    const startDate = nightsListInner[0];
    const endDate = nightsListInner[nightsListInner.length - 1];
    // property_rates/blocked_dates key on the slug (e.g. "harbor-court"),
    // matching how the admin panel writes property_id — not property.id.
    void fetchRateOverrides(property.slug, startDate, endDate).then(setRateOverrides);
    void fetchBlockedDates(property.slug, startDate, endDate).then(setBlockedDates);
    if (isMultiRoomProperty(property.id)) {
      // Full checkIn/checkOut here, not startDate/endDate — those are
      // night-inclusive bounds (endDate is the last *night*, not checkout),
      // which would silently drop the final night from the availability check.
      void computeAvailableRooms(property.slug, checkIn, checkOut, property.total_inventory).then(setAvailability);
    }
  }, [property, checkIn, checkOut, nights]);

  useEffect(() => {
    loadRatesAndAvailability();
  }, [loadRatesAndAvailability]);

  // Refetch when the admin updates rates/availability — same tab or another tab
  useEffect(() => {
    function onStorageChange(e: StorageEvent) {
      if (e.key === "plix_data_updated") loadRatesAndAvailability();
    }
    window.addEventListener("plix-data-change", loadRatesAndAvailability);
    window.addEventListener("storage", onStorageChange);
    return () => {
      window.removeEventListener("plix-data-change", loadRatesAndAvailability);
      window.removeEventListener("storage", onStorageChange);
    };
  }, [loadRatesAndAvailability]);

  useEffect(() => {
    if (!property || !datesChosen || nights === 0) return;
    const key = `${property.slug}:${checkIn}:${checkOut}`;
    if (lastAvailabilityEventRef.current === key) return;
    lastAvailabilityEventRef.current = key;
    trackFunnelEvent("check_availability", {
      property_slug: property.slug,
      ...(datesBlocked ? { failure_reason: "no_availability" } : {}),
    });
  }, [property, datesChosen, nights, checkIn, checkOut, datesBlocked]);

  if (!property) return <Fallback title="We couldn't find that stay" />;

  const enclaveEntity = property.enclave ? ENCLAVE_ENTITIES[property.enclave] : undefined;
  // Phase 3's "Nearby" section: 2-3 real blog guides that already mention
  // this property's area — same matching locations.$slug.tsx's own "Travel
  // Guides & Local Insights" section uses, so a post never gets linked from
  // two different pages under two different claims about what it covers.
  const relatedPosts = blogPosts.filter((post) => postMentionsLocation(post, property.location)).slice(0, 3);


  function handleRoomsChange(value: number) {
    setRooms(value);
    const newMax = maxGuestsForRooms(value, property.max_guests);
    if (guests > newMax) {
      setGuests(newMax);
      setGuestError(`Maximum ${GUESTS_PER_ROOM} guests allowed per room. Please select additional rooms to continue.`);
    } else {
      setGuestError("");
    }
  }

  function handleGuestsChange(value: number) {
    setGuests(value);
    if (isMultiRoom && value > maxGuestsForRooms(rooms, property.max_guests)) {
      setGuestError(`Maximum ${GUESTS_PER_ROOM} guests allowed per room. Please select additional rooms to continue.`);
    } else {
      setGuestError("");
    }
  }

  return (
    // White page behind the property (full-bleed via the shadow/clip-path
    // trick, so the container keeps its width): calmer than the cream,
    // lets the photos carry the colour.
    <div className="mx-auto max-w-7xl bg-card px-4 py-8 pb-24 shadow-[0_0_0_100vmax_var(--card)] [clip-path:inset(0_-100vmax)] md:px-6 md:pb-8">
      {/* Phones: photos first, then name/location/rating (StayVista-style);
          the breadcrumb only shows from md up. */}
      <div className="flex flex-col">
      <div className="flex items-center justify-between gap-4 max-md:hidden">
      <nav className="text-sm text-muted-foreground">
        <Link to="/" className="hover:text-primary">
          Home
        </Link>
        <span className="px-2">/</span>
        <Link to="/stays" className="hover:text-primary">
          Villas and Hotels in North Goa
        </Link>
        <span className="px-2">/</span>
        <Link to="/locations/$slug" params={{ slug: locationSlug(property.location) }} className="hover:text-primary">
          {property.location}
        </Link>
        <span className="px-2">/</span>
        <span className="text-foreground">{property.name}</span>
      </nav>
        <a
          href={`/properties/${property.slug}/brochure`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-primary/40 px-3.5 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-accent"
        >
          <FileText className="size-3.5" aria-hidden />
          View Brochure
        </a>
      </div>

      {/* Photos-first ordering: the gallery comes right after the header,
          before the Key Facts summary — a guest sees the villa before a
          spec sheet about it. */}
      <section id="photo-gallery" className="max-md:order-first">
        <PropertyHeroGallery
          images={images}
          imageKeys={property.image_keys}
          videos={property.videos ?? []}
          propertyName={property.name}
          propertySlug={property.slug}
          location={property.location}
        />
      </section>

      </div>

      <PropertySubNav />

      <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-12 items-start">
        <div className="lg:col-span-8">
          <header>
            <div className="flex items-start justify-between gap-3">
              <h1 className="text-[28px] font-semibold leading-tight text-navy md:text-4xl">{property.name}</h1>
              <a
                href={`/properties/${property.slug}/brochure`}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-1 inline-flex shrink-0 items-center gap-1 rounded-full border border-primary/40 px-3 py-1.5 text-xs font-semibold text-primary md:hidden"
              >
                <FileText className="size-3.5" aria-hidden />
                Brochure
              </a>
            </div>
            {propertyTagline(property) && (
              <p className="mt-2 inline-flex rounded-full bg-accent px-3 py-1 text-xs font-semibold text-accent-foreground">{propertyTagline(property)}</p>
            )}
            <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <MapPin className="size-4 text-primary" aria-hidden />
                <span>
                <Link to="/locations/$slug" params={{ slug: locationSlug(property.location) }} className="hover:text-primary hover:underline">
                  {property.location}
                </Link>
                {`, ${property.region}`}
                {/* Same postal code map the schema's address block uses
                    (LOCATION_POSTAL_CODES in seo.ts) — visible NAP text and the
                    LodgingBusiness JSON-LD address should never disagree. */}
                {LOCATION_POSTAL_CODES[property.location] && `, ${LOCATION_POSTAL_CODES[property.location]}`}
                </span>
              </span>
              {property.distance_to_beach && (
                <>
                  {/* A real separator character, not just the parent's CSS gap:
                      the postcode span above and this one are visually spaced by
                      gap-x-4 alone, with no actual text between them — fine on
                      screen, but "403512" and "2 mins walk" concatenate into
                      "4035122 mins walk" for anything reading text content
                      rather than rendered layout (a crawler's text snapshot,
                      some screen-reader modes, copy-paste). */}
                  <span aria-hidden className="text-muted-foreground/60">·</span>
                  <span className="flex items-center gap-1.5">
                    <Footprints className="size-4 text-primary" aria-hidden />
                    {property.distance_to_beach}
                  </span>
                </>
              )}
            </p>
            {/* Brand-search Phase 1: the first paragraph after the H1 is the text
                Google most often pulls as the SERP snippet — generated from data
                (propertyIntroParagraph in seo.ts), not hand-typed, so it always
                states the plain official name, locality and real key facts. */}
            {avgRating !== null && (
              <a href="#reviews" className="mt-2 inline-flex items-center gap-2 text-sm">
                <span className="inline-flex items-center gap-1">
                  <span className="text-primary">★</span>
                  <span className="font-semibold text-navy">{avgRating.toFixed(1)}</span>
                  <span className="text-muted-foreground">/5</span>
                </span>
                <span className="h-4 w-px bg-border" aria-hidden />
                <span className="font-medium text-primary underline-offset-2 hover:underline">{allPropertyReviews.length} Reviews</span>
              </a>
            )}
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-foreground/90">
              {propertyIntroParagraph(property)}
            </p>
          </header>

          <div id="highlights" className="scroll-mt-32">
          <PropertyQuickFacts
            propertyName={property.name}
            roomsLabel={roomsLabel}
            roomsCount={roomsCount}
            bathrooms={property.bathrooms}
            maxGuests={property.max_guests}
            amenityTags={property.amenity_tags}
            hasMeals={hasRestaurant || hasBreakfast}
            avgRating={avgRating}
            reviewCount={allPropertyReviews.length}
          />
          </div>

          <PropertyConnectBanner propertyName={property.name} />
          <PropertyPlixExperience />

          <section id="overview" className="mt-10 scroll-mt-32">
            <h2 className="text-xl font-semibold text-navy md:text-[22px]">{property.name} overview</h2>
            <p className="mt-3 leading-relaxed text-muted-foreground">{property.description}</p>
            {/* Spelling/aka variants: one natural sentence, kept out of the
                page's opening lines (schema alternateName carries the rest). */}
            {propertySearchVariantSentence(property) && (
              <p className="mt-2 text-xs text-muted-foreground">{propertySearchVariantSentence(property)}</p>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              <a href="#spaces" className="rounded-lg border border-navy px-4 py-2 text-sm font-semibold text-navy transition-colors hover:bg-muted">
                Explore Your Stay
              </a>
              <a href="#faqs" className="rounded-lg border border-navy px-4 py-2 text-sm font-semibold text-navy transition-colors hover:bg-muted">
                FAQ&apos;s
              </a>
            </div>
            <PropertyKeyFacts
              property={property}
              isMultiRoom={isMultiRoom}
              roomsLabel={roomsLabel}
              roomsCount={roomsCount}
            />

          </section>

          <PropertyRefundTimeline propertyName={property.name} />
          <PropertyCheckinRulesCard />

          {/* One gallery only: the hero/lightbox. Spaces shows one labelled
              photo per room/area (no second "photo gallery" strip). */}
          <PropertySpaces images={images} imageKeys={property.image_keys} propertyName={property.name} />

          <div id="reviews" className="scroll-mt-32">
            <PropertyReviewsSection propertyId={property.id} propertyName={property.name} />
          </div>

          <PropertyAmenitiesGrid propertyName={property.name} tags={property.amenity_tags} />

          <section id="meals" className="mt-10 scroll-mt-32">
            <h2 className="text-xl font-semibold text-navy md:text-[22px]">{property.name} dining &amp; meals</h2>
            {hasRestaurant ? (
              <p className="mt-3 leading-relaxed text-muted-foreground">
                {property.name} has an on-site restaurant serving local and international dishes, so
                you can eat in without leaving the property.
              </p>
            ) : hasBreakfast ? (
              <p className="mt-3 leading-relaxed text-muted-foreground">
                Breakfast is included during your stay. For lunch and dinner, the villa's kitchen is
                fully equipped — cook your own meals, or ask your caretaker to arrange a private chef
                or a home-cooked Goan spread.
              </p>
            ) : (
              <p className="mt-3 leading-relaxed text-muted-foreground">
                This is a self-catered stay with a fully equipped kitchen — cook your own meals, or ask
                your caretaker to arrange a private chef, a local market run, or a home-cooked Goan
                spread on request.
              </p>
            )}
          </section>

          <section id="location" className="mt-10 scroll-mt-32">
            <h2 className="text-xl font-semibold text-navy md:text-[22px]">{property.name} location</h2>
            {enclaveEntity && (
              <p className="mt-1 text-sm text-foreground">
                Located within <span className="font-medium">{property.enclave}</span>, {enclaveEntity.locality}
              </p>
            )}
            <p className="mt-1 text-sm text-muted-foreground">
              {PROPERTY_STREET_ADDRESSES[property.slug] && `${PROPERTY_STREET_ADDRESSES[property.slug]}, `}
              {property.location}, {property.region}
              {LOCATION_POSTAL_CODES[property.location] && ` ${LOCATION_POSTAL_CODES[property.location]}`} · Reservations:{" "}
              <a
                href={CONCIERGE_TEL}
                onClick={() => {
                  trackFunnelEvent("click_call", { property_slug: property.slug, location: "concierge_line" });
                  trackLeadClick({ channel: "call", intent: "guest_booking", propertySlug: property.slug, ctaLocation: "property_hero" });
                }}
                className="font-medium text-primary hover:underline"
              >
                {SITE_PHONE_1}
              </a>
            </p>
            <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <div>
            {property.google_maps_embed_url ? (
              <div className="h-[320px] w-full overflow-hidden rounded-2xl border border-border shadow-soft">
                <iframe
                  src={property.google_maps_embed_url}
                  width="100%"
                  height="100%"
                  style={{ border: 0 }}
                  allowFullScreen
                  loading="lazy"
                  referrerPolicy="strict-origin-when-cross-origin"
                  className="size-full"
                  title={`Map showing the location of ${property.name}`}
                />
              </div>
            ) : null}
            {property.google_maps_url && (
              <a
                href={property.google_maps_url}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-navy px-4 py-2 text-xs font-semibold text-navy-foreground"
              >
                <MapPin className="size-3.5" aria-hidden />
                View on Google Maps
              </a>
            )}
            {!property.google_maps_embed_url && (
              <div className="relative mt-4 overflow-hidden rounded-2xl border border-border bg-muted">
                <div className="flex aspect-[16/9] flex-col items-center justify-center gap-2 bg-[radial-gradient(circle_at_30%_30%,color-mix(in_oklab,var(--primary)_18%,transparent),transparent_60%)] text-center">
                  <MapPin className="size-8 text-primary" aria-hidden />
                  <p className="font-medium text-navy">{property.name}</p>
                  <p className="text-sm text-muted-foreground">
                    {property.latitude?.toFixed(4)}, {property.longitude?.toFixed(4)} ·{" "}
                    {property.location}, Goa
                  </p>
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${property.latitude},${property.longitude}`}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-2 rounded-full bg-navy px-4 py-2 text-xs font-semibold text-navy-foreground"
                  >
                    Open in Google Maps
                  </a>
                </div>
              </div>
            )}
            </div>
            <div>
              <p className="text-sm font-semibold text-navy">Nearby places</p>
            <ul className="mt-2 divide-y divide-border rounded-2xl border border-border bg-card">
              {property.nearby.map((n) => (
                <li key={n.name} className="flex items-center justify-between px-5 py-3.5 text-sm">
                  <span className="text-foreground">{n.name}</span>
                  <span className="text-muted-foreground">{n.distance}</span>
                </li>
              ))}
            </ul>
            </div>
            </div>
          </section>

          <section id="experiences" className="mt-10 scroll-mt-32">
            <h2 className="text-xl font-semibold text-navy md:text-[22px]">Experiences at {property.name}</h2>
            <PropertyExperienceCards propertyName={property.name} propertySlug={property.slug} />
            <PropertyAirportFares />
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
              <Link
                to="/locations/$slug"
                params={{ slug: locationSlug(property.location) }}
                className="font-medium text-primary hover:underline"
              >
                More on staying in {property.location} →
              </Link>
              {relatedPosts.map((post) => (
                <Link
                  key={post.id}
                  to="/blog/$slug"
                  params={{ slug: post.slug }}
                  className="text-foreground/80 hover:text-primary hover:underline"
                >
                  {post.title}
                </Link>
              ))}
            </div>
          </section>

          <PropertyFaq faqs={buildPropertyFaqs(property)} propertyName={property.name} />
        </div>

        <aside
          id="book"
          className="lg:col-span-4 sticky top-24 self-start max-h-[calc(100vh-7rem)] overflow-y-auto"
          style={{ top: asideTop }}
        >
          {/* Booking card, StayVista-style: price first, then one bordered
              panel of Check-in / Check-out / Guests / Rooms cells, one dark
              button. The breakdown and promo code appear only once dates
              are picked, so the empty state stays short. */}
          <div className="rounded-2xl border border-border bg-card shadow-soft">
            <div className="rounded-t-2xl bg-gradient-to-br from-[#FBEFE6] via-card to-[#F3EDF3] p-5">
              {datesChosen && nights > 0 ? (
                <p className="flex flex-wrap items-baseline gap-x-1.5">
                  <span className="text-[28px] font-semibold leading-none text-navy">
                    {formatINR(Math.round(subtotal / nights))}
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {roomPriceMultiplier > 1 ? `(for ${roomPriceMultiplier} rooms) ` : ""}per night
                    {hasCustomRate ? " (avg)" : ""} + taxes
                  </span>
                </p>
              ) : (property.starting_price ?? property.base_price) > 0 ? (
                <p className="flex flex-wrap items-baseline gap-x-1.5">
                  <span className="text-sm text-muted-foreground">From</span>
                  <span className="text-[28px] font-semibold leading-none text-navy">
                    {formatINR(property.starting_price ?? property.base_price)}
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {isMultiRoom ? "per room " : ""}per night + taxes
                  </span>
                </p>
              ) : (
                <p className="text-base font-semibold text-navy">Select dates to view price</p>
              )}

              <div className="mt-4 overflow-hidden rounded-xl border border-border bg-card">
                <div className="grid grid-cols-2 divide-x divide-border">
                  <DateCell
                    id="book-check-in"
                    label="Check-in"
                    value={checkInChosen ? checkIn : ""}
                    min={todayISO()}
                    onChange={(v) => {
                      setCheckIn(v);
                      setCheckInChosen(true);
                      // Keep the (not yet chosen) check-out after the new check-in.
                      if (!checkOutChosen || v >= checkOut) setCheckOut(addDaysISO(v, 1));
                      trackFunnelEvent("select_dates", { property_slug: property.slug, field: "check_in" });
                    }}
                  />
                  <DateCell
                    id="book-check-out"
                    label="Check-out"
                    value={checkOutChosen ? checkOut : ""}
                    min={checkInChosen ? addDaysISO(checkIn, 1) : todayISO()}
                    onChange={(v) => {
                      setCheckOut(v);
                      setCheckOutChosen(true);
                      trackFunnelEvent("select_dates", { property_slug: property.slug, field: "check_out" });
                    }}
                  />
                </div>
                <div className={`grid divide-x divide-border border-t border-border ${isMultiRoom ? "grid-cols-2" : "grid-cols-1"}`}>
                  <StepperCell
                    label="Guests"
                    value={guests}
                    unit={guests === 1 ? "Guest" : "Guests"}
                    min={1}
                    max={effectiveMaxGuests}
                    onChange={handleGuestsChange}
                  />
                  {isMultiRoom && (
                    <StepperCell
                      label="Rooms"
                      value={rooms}
                      unit={rooms === 1 ? "Room" : "Rooms"}
                      min={1}
                      max={maxRooms}
                      disabled={bookingMode === "whole"}
                      onChange={handleRoomsChange}
                    />
                  )}
                </div>
              </div>

              {canBookWhole && (
                <div className="mt-3 grid grid-cols-2 gap-1 rounded-full border border-border bg-card p-1">
                  {(["rooms", "whole"] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setBookingMode(mode)}
                      className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                        bookingMode === mode ? "bg-navy text-navy-foreground" : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {mode === "rooms" ? "Individual rooms" : "Entire bungalow"}
                    </button>
                  ))}
                </div>
              )}
              {bookingMode === "whole" && isMultiRoom && (
                <p className="mt-2 text-[11px] text-muted-foreground">All {property.total_inventory} rooms included</p>
              )}
              {extraGuestPricingApplies && (
                <p className="mt-2 text-[11px] text-muted-foreground">
                  {defaultGuests} guests included · {formatINR(extraGuestRate(property.id))} per extra guest, per night
                </p>
              )}
              {guestError && <p className="mt-2 text-xs text-red-600">{guestError}</p>}
            </div>

            <div className="p-5 pt-4">
            {!datesChosen ? (
              <p className="rounded-lg bg-accent px-3 py-2 text-center text-xs font-medium text-accent-foreground">
                Book direct &amp; save — zero OTA commission
              </p>
            ) : (
            <div className="space-y-2 text-sm">
              {nights > 0 && hasCustomRate ? (
                <div className="space-y-1">
                  {nightsList.map((n, i) => (
                    <div key={n} className="flex justify-between text-muted-foreground">
                      <span>{shortDateLabel(n)}</span>
                      <span className="text-foreground">{formatINR((nightlyRates[i] ?? 0) - extraGuestChargePerNight)}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex justify-between text-muted-foreground">
                  <span>
                    {formatINR(property.base_price)}
                    {roomPriceMultiplier > 1 ? ` × ${roomPriceMultiplier} room${roomPriceMultiplier === 1 ? "" : "s"}` : ""} ×{" "}
                    {nights} night{nights === 1 ? "" : "s"}
                  </span>
                  <span className="text-foreground">{formatINR(subtotal - extraGuestChargePerNight * nights)}</span>
                </div>
              )}
              {extraGuests > 0 && (
                <div className="flex justify-between text-muted-foreground">
                  <span>
                    {extraGuests} extra guest{extraGuests === 1 ? "" : "s"} × {formatINR(extraGuestRate(property.id))} ×{" "}
                    {nights} night{nights === 1 ? "" : "s"}
                  </span>
                  <span className="text-foreground">{formatINR(extraGuestChargePerNight * nights)}</span>
                </div>
              )}

              <div className="border-t border-border pt-3">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <Tag className="size-3.5 text-primary" aria-hidden />
                  Have a promo code?
                </p>
                <div className="mt-1.5 flex gap-2">
                  <input
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        void handleApplyCoupon();
                      }
                    }}
                    disabled={Boolean(appliedCoupon?.valid) || couponChecking || nights === 0}
                    placeholder="Enter code"
                    className="min-h-[38px] w-full rounded-lg border border-input bg-background px-3 py-2 text-xs uppercase tracking-wide outline-none transition-shadow focus:ring-2 focus:ring-ring/40 disabled:opacity-60"
                  />
                  {appliedCoupon?.valid ? (
                    <button
                      type="button"
                      onClick={handleRemoveCoupon}
                      className="shrink-0 rounded-lg border border-border px-3 py-2 text-xs font-semibold text-foreground hover:bg-accent"
                    >
                      Remove
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleApplyCoupon()}
                      disabled={!couponInput.trim() || couponChecking || nights === 0}
                      className="shrink-0 rounded-lg bg-navy px-3 py-2 text-xs font-semibold text-navy-foreground disabled:opacity-60"
                    >
                      {couponChecking ? <Loader2 className="size-3.5 animate-spin" /> : "Apply"}
                    </button>
                  )}
                </div>
                {appliedCoupon && !appliedCoupon.valid && (
                  <p className="mt-1.5 text-xs text-red-600">{appliedCoupon.error}</p>
                )}
                {appliedCoupon?.valid && (
                  <div className="mt-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700">
                    ✓ Applied {formatINR(appliedCoupon.discountAmount)} discount
                  </div>
                )}
              </div>
              {discountAmount > 0 && appliedCoupon?.valid && (
                <div className="flex justify-between text-muted-foreground">
                  <span>Coupon ({appliedCoupon.code})</span>
                  <span className="text-foreground">-{formatINR(discountAmount)}</span>
                </div>
              )}
              <div className="flex justify-between text-muted-foreground">
                <span>{gstLabel(gstRate)}</span>
                <span className="text-foreground">{formatINR(taxes)}</span>
              </div>
              <div className="flex justify-between border-t border-border pt-3 text-base font-semibold text-navy">
                <span>Total</span>
                <span>{formatINR(total)}</span>
              </div>
            </div>
            )}

            {datesBlocked && (
              <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {insufficientRooms
                  ? `Not enough rooms available for ${rooms} room${rooms === 1 ? "" : "s"} on some of the selected dates. Try fewer rooms or different dates.`
                  : "Some of the selected dates are unavailable. Please choose different dates."}
              </div>
            )}

            <button
              type="button"
              disabled={(datesChosen && (nights === 0 || datesBlocked)) || Boolean(guestError)}
              onClick={() => {
                // No dates yet: open the check-in calendar instead of a dead,
                // greyed-out button.
                if (!datesChosen || nights === 0) {
                  openDatePicker(checkInChosen ? "book-check-out" : "book-check-in");
                  return;
                }
                trackFunnelEvent("click_book", { property_slug: property.slug, location: "desktop_widget" });
                setCheckoutOpen(true);
              }}
              className="mt-4 w-full rounded-xl bg-navy px-6 py-3.5 text-base font-semibold text-navy-foreground transition-colors hover:bg-navy/90 disabled:cursor-not-allowed disabled:opacity-60 min-h-[48px]"
            >
              {!datesChosen || nights === 0 ? "Select Dates" : datesBlocked ? "Dates unavailable" : "Book Direct Now"}
            </button>
            <DirectConciergeCall variant="sidebar" propertySlug={property.slug} propertyName={property.name} />
            <PropertyRatingBadge propertySlug={property.slug} />
            <PropertyTrustStrip propertyName={property.name} />
            <PropertyAlsoListed propertySlug={property.slug} />
            </div>
          </div>

          <div className="mt-3">
            <SidebarHostButtons propertyName={property.name} propertySlug={property.slug} />
          </div>
          <div className="mt-4">
            <PropertyHostBlock />
          </div>
        </aside>
      </div>

      <PropertyExploreMore currentSlug={property.slug} />

      {/* Mobile-only sticky booking bar — the <aside> booking card above
          just flows inline on mobile (no lg:col-span-4 sidebar), so without
          this a guest has to scroll all the way back up to book. Mirrors
          the desktop CTA's own logic: no dates picked yet scrolls to the
          booking form instead of opening checkout with nothing selected. */}
      <div className="fixed inset-x-0 bottom-0 z-[60] flex items-center justify-between gap-2 border-t border-border bg-card px-3 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shadow-lift min-[400px]:gap-3 min-[400px]:px-4 lg:hidden">
        {datesChosen && nights > 0 ? (
          <div>
            <div className="flex items-baseline gap-1">
              <span className="text-lg font-semibold text-navy">{formatINR(total)}</span>
              <span className="text-xs text-muted-foreground">total</span>
            </div>
            <p className="text-[11px] text-muted-foreground">
              {nights} night{nights === 1 ? "" : "s"}, incl. GST
            </p>
          </div>
        ) : (
          (property.starting_price ?? property.base_price) > 0 ? (
            <div>
              <p className="whitespace-nowrap">
                <span className="text-xs text-muted-foreground">From </span>
                <span className="text-lg font-semibold text-navy">{formatINR(property.starting_price ?? property.base_price)}</span>
                <span className="text-xs text-muted-foreground"> /night</span>
              </p>
              <p className="text-[11px] text-muted-foreground">+ taxes · select dates</p>
            </div>
          ) : (
            <p className="text-xs font-medium leading-tight text-muted-foreground">Select dates<br />to see price</p>
          )
        )}
        {/* One-tap call / WhatsApp for mobile guests (most traffic is mobile;
            many prefer to ask before booking). WhatsApp names the property. */}
        {/* WhatsApp only where the bar has room for it beside the split CTA;
            "Connect with Host" on the page covers narrower phones. */}
        <div className="ml-auto hidden shrink-0 items-center gap-2 min-[430px]:flex">
          <a
            href={whatsappLink(SITE_PHONE_1, `Hi, I'd like to book ${property.name}. Are my dates available?`)}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => {
              trackFunnelEvent("click_whatsapp", { property_slug: property.slug, location: "mobile_sticky_bar" });
              trackLeadClick({ channel: "whatsapp", intent: "guest_booking", propertySlug: property.slug, ctaLocation: "sticky_bar" });
            }}
            aria-label={`WhatsApp The Plix about ${property.name}`}
            className="flex size-11 items-center justify-center rounded-full bg-[#25D366] text-white transition-transform active:scale-95"
          >
            <MessageCircle className="size-5" aria-hidden />
          </a>
        </div>
        {/* Split CTA: call the concierge | reserve. */}
        <div className="ml-auto flex shrink-0 items-stretch min-[430px]:ml-0">
        <DirectConciergeCall variant="sticky" propertySlug={property.slug} propertyName={property.name} />
        <button
          type="button"
          onClick={() => {
            if (!datesChosen || nights === 0 || datesBlocked || guestError) {
              if (!datesChosen) openDatePicker(checkInChosen ? "book-check-out" : "book-check-in");
              else document.getElementById("book")?.scrollIntoView({ behavior: "smooth", block: "start" });
            } else {
              trackFunnelEvent("click_book", { property_slug: property.slug, location: "mobile_sticky_bar" });
              setCheckoutOpen(true);
            }
          }}
          className="whitespace-nowrap rounded-r-full bg-navy px-3.5 py-2 text-sm font-semibold text-navy-foreground shadow-soft transition-transform active:scale-95"
        >
          {!datesChosen || nights === 0 ? "Select Dates" : "Book Now"}
        </button>
        </div>
      </div>

      <PropertyConciergeWidget propertyName={property.name} propertySlug={property.slug} />

      {checkoutOpen && (
        <Suspense fallback={null}>
          <CheckoutModal
            property={property}
            checkIn={checkIn}
            checkOut={checkOut}
            guests={guests}
            nights={nights}
            rooms={rooms}
            nightlyRates={nightlyRates}
            {...(appliedCoupon?.valid ? { initialCouponCode: appliedCoupon.code } : {})}
            onClose={() => setCheckoutOpen(false)}
          />
        </Suspense>
      )}
    </div>
  );
}

/** Opens a date input's native calendar (falls back to focus where
 * showPicker isn't supported). */
function openDatePicker(id: string) {
  trackEvent("check_availability_open", { property_slug: currentPropertySlugFromPath(), source: `property_${id}` });
  const el = document.getElementById(id) as HTMLInputElement | null;
  if (!el) return;
  el.scrollIntoView({ behavior: "smooth", block: "center" });
  try {
    el.showPicker();
  } catch {
    el.focus();
  }
}

const shortDateLabel = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });

/** One booking-card cell: small label, "Add date" or the picked date, with
 * the native date input layered on top so the whole cell opens the picker. */
function DateCell({
  id,
  label,
  value,
  min,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  min: string;
  onChange: (v: string) => void;
}) {
  return (
    <label htmlFor={id} className="relative block cursor-pointer px-3.5 py-2.5 transition-colors hover:bg-muted/60">
      <span className="block text-[11px] font-medium text-muted-foreground">{label}</span>
      <span className={`mt-0.5 block text-sm font-semibold ${value ? "text-navy" : "text-muted-foreground/70"}`}>
        {value ? shortDateLabel(value) : "Add date"}
      </span>
      <input
        id={id}
        type="date"
        min={min}
        value={value}
        onClick={(e) => {
          try {
            e.currentTarget.showPicker();
          } catch {
            /* older browsers open it on their own */
          }
        }}
        onChange={(e) => e.target.value && onChange(e.target.value)}
        aria-label={label}
        className="absolute inset-0 size-full cursor-pointer opacity-0 [color-scheme:light]"
      />
    </label>
  );
}

/** Booking-card cell with − / + buttons instead of a bare number box. */
function StepperCell({
  label,
  value,
  unit,
  min,
  max,
  disabled = false,
  onChange,
}: {
  label: string;
  value: number;
  unit: string;
  min: number;
  max: number;
  disabled?: boolean;
  onChange: (v: number) => void;
}) {
  const btn =
    "inline-flex size-7 shrink-0 items-center justify-center rounded-full border border-border text-navy transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40";
  return (
    <div className={`px-3.5 py-2.5 ${disabled ? "opacity-60" : ""}`}>
      <span className="block text-[11px] font-medium text-muted-foreground">{label}</span>
      <div className="mt-0.5 flex items-center justify-between gap-2">
        <span className="text-sm font-semibold text-navy">
          {value} {unit}
        </span>
        <span className="flex items-center gap-1.5">
          <button type="button" aria-label={`Fewer ${label.toLowerCase()}`} disabled={disabled || value <= min} onClick={() => onChange(value - 1)} className={btn}>
            −
          </button>
          <button type="button" aria-label={`More ${label.toLowerCase()}`} disabled={disabled || value >= max} onClick={() => onChange(value + 1)} className={btn}>
            +
          </button>
        </span>
      </div>
    </div>
  );
}
