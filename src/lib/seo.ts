import { resolveImages, type Property } from "./plix";
import { PROPERTY_LISTING_LINKS, BRAND_LISTING_LINKS } from "./listing-links";
import { REAL_RATING_SOURCES } from "./trust-config";

type ReviewData = {
  id: string;
  guest_name: string;
  rating: number;
  comment: string;
  guest_city?: string | null;
};

export const SITE_URL = "https://theplixgoa.com";
// The canonical brand/site name Google should surface as the search-result
// site name chip. Full descriptive phrasing ("The Plix Goa | Luxury Villas…")
// still lives in individual page <title> strings.
export const SITE_NAME = "The Plix";
export const SITE_PHONE_1 = "+91-9009800809";
/** The general/pre-booking enquiry line — distinct from SITE_PHONE_1
 * (reservations). Replaces the old SITE_PHONE_2 ("+91-9009800895"), which
 * every call site used as an interchangeable second reservations number —
 * retired outright rather than kept as a third number alongside these two. */
export const SITE_PHONE_ENQUIRY = "+91-9718913248";
export const SITE_EMAIL = "reservations@theplixgoa.com";
// The single public business address (owner decision B1): Harbor Court's
// own address, as listed on its Google Maps entry. Invoices and vouchers
// (pdf-voucher.ts, pms-company.ts) deliberately still carry the registered
// Candolim address and don't read this.
export const SITE_ADDRESS = {
  street: "537/2, 537/3, Coutinho Vaddo, Vagator",
  city: "Anjuna",
  postalCode: "403509",
  region: "Goa",
  country: "IN",
};
export const SITE_ADDRESS_LINE = `${SITE_ADDRESS.street}, ${SITE_ADDRESS.city}, ${SITE_ADDRESS.region} ${SITE_ADDRESS.postalCode}`;

// A property's own street address, shown only on that property's page and
// schema. Vivenda Chico's is the Candolim address that used to be the
// sitewide one (it's Vivenda Chico's Google Maps address).
export const PROPERTY_STREET_ADDRESSES: Record<string, string> = {
  "vivenda-chico": "House No. 786, Pintos Vaddo",
};
export const PRICE_RANGE = "₹4500 - ₹22000";

// Open Graph / Twitter / schema image URLs must be absolute — a bundled
// asset resolves to a root-relative path ("/assets/foo-abc123.jpg"), which
// link-preview crawlers can't fetch (they report "Failed to parse URL").
// Already-absolute URLs pass through untouched.
export function absoluteUrl(pathOrUrl: string): string {
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
  return `${SITE_URL}${pathOrUrl.startsWith("/") ? pathOrUrl : `/${pathOrUrl}`}`;
}

// Direct WhatsApp API link. wa.me/... answers with a 302 to this same
// endpoint, which link checkers count as a redirect; this one resolves
// straight to a 200. `phone` is digits only, country code included.
export function whatsappLink(phone: string, text?: string): string {
  const base = `https://api.whatsapp.com/send?phone=${phone.replace(/\D/g, "")}`;
  return text ? `${base}&text=${encodeURIComponent(text)}` : base;
}

// The one publisher entity (Plix Hospitality Private Limited). Same @id as
// the homepage brand entity (brandJsonLd) — that entity is typed
// Organization and is the only one declared for this business — so every
// page that names a publisher resolves to it instead of a lookalike.
const PUBLISHER_ORGANIZATION = {
  "@type": "Organization",
  "@id": `${SITE_URL}/#business`,
  name: "Plix Hospitality Private Limited",
  url: SITE_URL,
  logo: `${SITE_URL}/Plix_Transparent_(1).png`,
};

// Semi-static SSR pages (blog index, location/collection hubs, stays,
// property pages) are served from Vercel's edge for an hour, then served
// stale for up to a day while a fresh copy is fetched in the background —
// instead of re-running the SSR + DB queries for every visitor and crawler.
// Vercel rewrites this to max-age=0 in the header the browser sees, so the
// browser itself always revalidates; only the edge holds the copy.
export const EDGE_CACHE_CONTROL = "public, s-maxage=3600, stale-while-revalidate=86400";

// Editorial pages that change rarely (individual blog articles, location and
// collection hubs): a day at the edge, a week of stale-while-revalidate. Set
// per route (guarded on real data loading) rather than as blanket
// vercel.json rules, which would also cache 404s — e.g. a scheduled post
// hit before its publish time — and empty/degraded pages for the full day.
// A new deployment starts with an empty edge cache.
export const EDGE_CACHE_CONTROL_LONG = "public, max-age=0, s-maxage=86400, stale-while-revalidate=604800";

// Fallback-only budget: this list is tried in order and the first one that
// fits wins, so the keyword-forward "[year]" format (closest to what ranks
// best on CTR) is preferred whenever the property's own name is short enough
// to leave room for it, without ever emitting something over ~60 chars —
// same reasoning as BLOG_TITLE_BUDGET above, and the last candidate in each
// branch is guaranteed short regardless of name length.
const PROPERTY_TITLE_BUDGET = 60;

function basePropertyTitle(p: Property): string {
  if (p.seo_title) return p.seo_title;
  const beds =
    p.bedrooms <= 6
      ? `${p.bedrooms} BHK`
      : `${p.bedrooms} Bedroom`;
  const isResort = p.amenity_tags.some((t) =>
    t.toLowerCase().includes("resort") || t.toLowerCase().includes("boutique"),
  );
  const isBeachfront = p.distance_to_beach?.includes("walk");
  const year = new Date().getFullYear();

  const candidates: string[] = [];
  if (isBeachfront && p.location === "Morjim") {
    candidates.push(
      `Beachfront Resort Steps from Morjim Beach | ${p.name} [${year}]`,
      `${p.name} | Beachfront Resort Steps from Morjim Beach`,
    );
  } else if (isResort) {
    candidates.push(
      `Boutique Beach Resort in ${p.location} with Pool | ${p.name} [${year}]`,
      `Boutique Beach Resort in ${p.location} | ${p.name}`,
      `${p.name} | Premium Boutique Resort in ${p.location}, North Goa`,
    );
  } else if (p.bedrooms >= 8) {
    candidates.push(
      `${beds} Luxury Bungalow in ${p.location} with Pool | ${p.name} [${year}]`,
      `${beds} Luxury Bungalow in ${p.location} | ${p.name}`,
      `${p.name} | ${beds} Luxury Bungalow in ${p.location} with Pool`,
    );
  } else {
    candidates.push(
      `${beds} Luxury Villa in ${p.location} with Private Pool | ${p.name} [${year}]`,
      `${beds} Luxury Villa in ${p.location} with Pool | ${p.name}`,
      `${p.name} | ${beds} Luxury Private Pool Villa in ${p.location}, Goa`,
    );
  }
  return candidates.find((c) => c.length <= PROPERTY_TITLE_BUDGET) ?? candidates[candidates.length - 1]!;
}

// "The Plix Goa" (the fuller phrasing), not SITE_NAME ("The Plix", reserved
// for the og:site_name/schema short form — see its own comment above) — the
// brand suffix every property's rendered <title> was missing until now,
// despite that split already being the documented intent for these two
// constants.
export function propertySeoTitle(p: Property): string {
  // No brand-suffix auto-append: every property's seo_title below is now a
  // complete, deliberately length-budgeted title (50-60 chars, tuned for
  // Google's SERP truncation point). All 10 were hand-set together — an
  // auto-appended " | The Plix Goa" would silently blow that budget on
  // whichever ones don't already end with it, undoing the whole point.
  return basePropertyTitle(p);
}

// Same "no blind auto-append" rule as propertySeoTitle above, applied to
// blog posts: unlike properties, posts don't have a separate hand-tuned
// seo_title field — the post's own headline (already descriptive/complete
// editorial copy) is all there is, and post titles run long by nature. A
// suffix that always gets appended regardless of the base title's own
// length pushed 32 of 33 live posts past Google's ~60-char SERP budget —
// only add it when there's room left for it.
const BLOG_TITLE_SUFFIX = " | The Plix Goa";
const BLOG_TITLE_BUDGET = 60;
export function blogSeoTitle(rawTitle: string): string {
  const withSuffix = `${rawTitle}${BLOG_TITLE_SUFFIX}`;
  return withSuffix.length <= BLOG_TITLE_BUDGET ? withSuffix : rawTitle;
}

function basePropertyDescription(p: Property): string {
  if (p.seo_description) return p.seo_description;
  const beds = p.bedrooms <= 6 ? `${p.bedrooms} BHK` : `${p.bedrooms} bedroom`;
  // "power backup" is only true for a subset of real properties (confirmed
  // during the FAQ content audit) — checked against this property's own
  // amenity_tags rather than stated unconditionally, so this fallback never
  // asserts an amenity the property doesn't actually have.
  const hasPowerBackup = p.amenity_tags.some((t) => t.toLowerCase().includes("power backup"));
  const amenityLine = hasPowerBackup
    ? "private pool, caretaker & power backup"
    : "private pool & dedicated caretaker";
  return `Book ${p.name} direct from ₹${p.base_price.toLocaleString("en-IN")}/night. ${p.bedrooms} rooms, ${amenityLine} in ${p.location}, North Goa. Zero OTA fees.`;
}

export function propertySeoDescription(p: Property): string {
  // No auto-appended CTA sentence: every property's seo_description below
  // is now a complete, deliberately length-budgeted description (130-155
  // chars, USP-first). All 10 were hand-set together, most already ending
  // in their own direct-booking line ("Zero booking fees.", "Book direct &
  // save.", etc.) — appending the old ~106-char CTA sentence on top would
  // blow every one of those budgets, the same problem the title suffix had.
  return basePropertyDescription(p);
}

// There's no dedicated per-property OG-image asset pipeline in this repo
// (no public/og/ directory exists at all) — this used to point at
// /og/{slug}.jpg unconditionally, a URL that 404s for every single
// property. Using the property's own real first gallery image (already
// bundled and served) instead — resolveImages() always returns at least one
// entry (it falls back to a generic hero shot), so this is never empty.
export function propertyOgImage(p: Property): string {
  return absoluteUrl(resolveImages(p.image_keys)[0]!);
}

export function canonicalUrl(path: string): string {
  return `${SITE_URL}${path}`;
}

// Replaces what used to be three separate blocks — organizationJsonLd,
// localBusinessJsonLd, lodgingBusinessJsonLd — rendered simultaneously on
// every page. Schema.org's own type hierarchy is LodgingBusiness extends
// LocalBusiness extends Organization, so three differently-typed blocks
// describing the exact same real-world entity was genuine duplication, not
// three distinct facts. It stays ONE entity: LodgingBusiness (the most
// specific type, the one Google's lodging rich results key off) plus a
// literal "Organization" in the same @type array — see the note on @type
// below — with the richer fields from the old Organization block (sameAs,
// aggregateRating, logo) folded in.
//
// Render this on the homepage ONLY, not globally in __root.tsx — every
// property page already has its own primary LodgingBusiness/VacationRental
// entity (vacationRentalJsonLd), which references this one back via a
// lightweight `brand: { "@id": ... }` pointer instead of duplicating it.
// Having this full object present on every page (as it used to be) meant
// property pages carried two competing LodgingBusiness entities — that's
// what Google Rich Results was flagging as duplicate instances/ratings.
export function brandJsonLd() {
  return {
    "@context": "https://schema.org",
    // Both types on the one entity (rather than a second, separate
    // Organization block, which is what this function used to consolidate
    // away): LodgingBusiness is already a subtype of Organization in
    // schema.org, but validators/crawlers that look for a literal
    // "Organization" type don't follow that hierarchy.
    "@type": ["LodgingBusiness", "Organization"],
    "@id": `${SITE_URL}/#business`,
    // Legal entity name (matches the footer and public/entities.json);
    // "Plix Hospitality" / "The Plix" stay as alternate names.
    name: "Plix Hospitality Private Limited",
    alternateName: ["Plix Hospitality", "The Plix", "The Plix Goa", "Plix Goa", "The PlixGo", "Plex Goa"],
    legalName: "Plix Hospitality Private Limited",
    description:
      "Luxury private pool villas, boutique resorts, and sprawling bungalows in Anjuna, Vagator, Assagao, Morjim, and Candolim, North Goa. Book direct and skip commission.",
    url: SITE_URL,
    logo: `${SITE_URL}/Plix_Transparent_(1).png`,
    image: `${SITE_URL}/Plix_Transparent_(1).png`,
    telephone: SITE_PHONE_1,
    email: SITE_EMAIL,
    priceRange: PRICE_RANGE,
    address: {
      "@type": "PostalAddress",
      streetAddress: SITE_ADDRESS.street,
      addressLocality: SITE_ADDRESS.city,
      addressRegion: SITE_ADDRESS.region,
      postalCode: SITE_ADDRESS.postalCode,
      addressCountry: SITE_ADDRESS.country,
    },
    areaServed: ["Vagator", "Anjuna", "Assagao", "Morjim", "Candolim"],
    knowsAbout: [
      "Luxury private pool villas in North Goa",
      "Villa management in Goa",
      "Vacation rental and holiday home management",
      "Airbnb property management in Goa",
    ],
    // The owner-facing management service (/partner) — full entity in
    // partnerServiceJsonLd below.
    makesOffer: { "@type": "Offer", itemOffered: { "@id": PARTNER_SERVICE_ID } },
    contactPoint: [
      { "@type": "ContactPoint", telephone: SITE_PHONE_1, contactType: "reservations", areaServed: "IN" },
      { "@type": "ContactPoint", telephone: SITE_PHONE_ENQUIRY, contactType: "customer service", areaServed: "IN" },
    ],
    // YouTube/LinkedIn/Google Business Profile/Airbnb host profile stay out
    // until BRAND_LISTING_LINKS (listing-links.ts) has a real URL for each —
    // same "never a guessed/placeholder URL" rule as the property-level
    // sameAs below.
    sameAs: [
      "https://www.facebook.com/theplixgoa",
      BRAND_LISTING_LINKS.instagram,
      "https://x.com/theplixgoa",
      "https://api.whatsapp.com/send?phone=919009800809",
      BRAND_LISTING_LINKS.youtube,
      BRAND_LISTING_LINKS.linkedin,
      BRAND_LISTING_LINKS.googleBusinessProfile,
      BRAND_LISTING_LINKS.airbnbHostProfile,
    ].filter((url): url is string => Boolean(url)),
    // No aggregateRating here: Google's structured data guidelines treat a
    // self-reported rating on an Organization/LodgingBusiness entity (not
    // backed by individual Review items anyone can inspect) as exactly the
    // kind of self-serving rating they ignore or flag as spam — see
    // vacationRentalJsonLd below, which only emits one when real
    // (reviews.length > 0) Review items back it up, same rule applied here.
  };
}

/**
 * AboutPage / ContactPage for /about and /contact. Both point at the one
 * brand entity (brandJsonLd's @id, full block on the homepage). The contact
 * page also restates the entity's name, alternate names and phone numbers
 * under that same @id, so the page Google reads for "The Plix Goa contact
 * number" ties +91-9009800809 to the brand itself. No rating or reviews
 * here (see the note at the end of brandJsonLd).
 */
export function brandWebPageJsonLd(input: { type: "AboutPage" | "ContactPage"; path: string; name: string; description: string }) {
  const url = `${SITE_URL}${input.path}`;
  const brand =
    input.type === "ContactPage"
      ? {
          "@type": ["LodgingBusiness", "Organization"],
          "@id": `${SITE_URL}/#business`,
          name: "Plix Hospitality Private Limited",
          alternateName: ["The Plix Goa", "Plix Goa", "The PlixGo", "The Plix", "Plix Hospitality"],
          url: SITE_URL,
          telephone: SITE_PHONE_1,
          email: SITE_EMAIL,
          address: {
            "@type": "PostalAddress",
            streetAddress: SITE_ADDRESS.street,
            addressLocality: SITE_ADDRESS.city,
            addressRegion: SITE_ADDRESS.region,
            postalCode: SITE_ADDRESS.postalCode,
            addressCountry: SITE_ADDRESS.country,
          },
          contactPoint: [
            { "@type": "ContactPoint", telephone: SITE_PHONE_1, contactType: "reservations", areaServed: "IN", availableLanguage: ["English", "Hindi"] },
            { "@type": "ContactPoint", telephone: SITE_PHONE_ENQUIRY, contactType: "customer service", areaServed: "IN" },
          ],
        }
      : { "@id": `${SITE_URL}/#business` };
  return {
    "@context": "https://schema.org",
    "@type": input.type,
    "@id": `${url}#webpage`,
    url,
    name: input.name,
    description: input.description,
    isPartOf: { "@id": `${SITE_URL}/#website` },
    about: { "@id": `${SITE_URL}/#business` },
    mainEntity: brand,
  };
}

export function websiteJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${SITE_URL}/#website`,
    name: SITE_NAME,
    alternateName: ["The Plix Goa", "ThePlix", "Plix Goa", "The PlixGo", "Plix Hospitality", "Plex Goa"],
    url: `${SITE_URL}/`,
    // References brandJsonLd's own Organization entity by @id rather than
    // duplicating its fields — same pattern vacationRentalJsonLd's
    // parentOrganization already uses.
    publisher: { "@type": "Organization", "@id": `${SITE_URL}/#business` },
    potentialAction: {
      "@type": "SearchAction",
      target: `${SITE_URL}/stays?location={search_term_string}`,
      "query-input": "required name=search_term_string",
    },
  };
}

// Shared compounds that contain more than one bookable property. The @id
// matches the one declared in public/entities.json, and hasMap is the same
// CID link Casa Marina, Casa Moana and Casa Meadows all carry as their own
// google_maps_url (one shared Google Business Profile, see plix.ts).
// `locality` matches Property.location ("Anjuna") for all three — confirmed
// by the business (B2) after an earlier, now-resolved discrepancy where this
// compound's own public-facing copy (llms.txt, entities.json) said Vagator.
export const ENCLAVE_ENTITIES: Record<string, { id: string; hasMap: string; locality: string }> = {
  "Marina Villas by The Plix": {
    id: `${SITE_URL}/#marina-villas`,
    hasMap: "https://www.google.com/maps?cid=10368503730610958977",
    locality: "Anjuna",
  },
};

// Real, location-specific PIN codes — not one hardcoded code applied to
// every property regardless of which of these five areas it's actually in
// (a Candolim villa doesn't share a PIN with an Assagao one). Exported so
// property.$slug.tsx can render the same postal code in the visible NAP
// block that this file already uses in the address schema below — the
// whole point of "NAP consistency" is that the two never drift apart.
export const LOCATION_POSTAL_CODES: Record<string, string> = {
  Vagator: "403509",
  Anjuna: "403509",
  Assagao: "403507",
  Morjim: "403512",
  Candolim: "403515",
};

// The descriptor phrase that used to be stacked into these 5 properties'
// <h1> alongside the name ("Casa Marina by The Plix — 3 BHK Luxury Private
// Pool Villa") — the brand-search brief requires the H1 to be the exact
// plain name instead (so Google's name-match for brand searches is never
// diluted by extra text), so this text moved to a subtitle directly under
// the H1 rather than being dropped. Still a hand-set lookup, not a derived
// formula — the original marketing phrasing ("Luxury", "Grand", "Boutique")
// isn't something propertyIntroParagraph's plain factual sentence should
// try to regenerate.
const PROPERTY_TAGLINE: Record<string, string> = {
  "casa-marina": "3 BHK Luxury Private Pool Villa",
  "casa-moana": "4 BHK Boutique Private Pool Villa",
  "casa-meadows": "5 BHK Grand Private Pool Villa",
  "harbor-court": "Boutique Resort with Pool",
  "vivenda-chico": "8 BHK Heritage Bungalow",
};
export function propertyTagline(p: Property): string | undefined {
  return PROPERTY_TAGLINE[p.slug];
}

// Short anchor-text form of the same brand lock, for cross-links (e.g. the
// "Explore More Properties" carousel) where the full H1 descriptor would be
// too long. Falls back to the plain property name for the 7 properties not
// covered by this entity-lock task.
const SISTER_BRAND_NAMES: Record<string, string> = {
  "casa-marina": "Casa Marina by The Plix",
  "casa-moana": "Casa Moana by The Plix",
  "casa-meadows": "Casa Meadows by The Plix",
  "harbor-court": "Harbor Court Vagator by The Plix",
  "vivenda-chico": "Vivenda Chico Candolim by The Plix",
};
export function sisterBrandName(p: Property): string {
  return SISTER_BRAND_NAMES[p.slug] ?? p.name;
}

// Multi-room properties (Hotel/Resort in Phase 2's schema terms) vs. a
// single whole-villa unit — used here only to pick "rooms" vs "BHK" wording
// for the intro paragraph below; same three slugs isMultiRoomProperty (in
// rates.ts) treats as resort-style inventory, duplicated here as a plain
// slug set rather than importing rates.ts, which would pull in more than
// this file needs just to answer "room or villa?".
const RESORT_SLUGS = new Set(["harbor-court", "morjim-pride", "the-plix-resort-morjim"]);

// schema.org @type for each property's structured data: the 3 multi-room
// resort properties get the more specific "Resort" (already a real
// schema.org LodgingBusiness subtype — reused from the enclave
// containedInPlace entity below, not introduced here), every whole-villa
// property gets "VacationRental". Both are valid, more specific subtypes of
// LodgingBusiness than the generic literal this used to emit everywhere.
export function propertySchemaType(p: Property): "VacationRental" | "Resort" {
  return RESORT_SLUGS.has(p.slug) ? "Resort" : "VacationRental";
}

// Search variants from the brand-search brief's own table — real, given
// data (what guests actually type, spelling variants included), never
// invented. Per Hard Rule: these only ever appear as schema alternateName
// or in one natural on-page sentence (see propertySearchVariantSentence
// below) — never as the displayed name, H1, slug or anywhere repeated.
const ALTERNATE_NAMES: Record<string, string[]> = {
  "casa-marina": ["Marina Villas by The Plix", "Casa Marina Goa"],
  "casa-moana": ["Casa Moyon", "Moana Casa", "Casa Moana Goa"],
  "casa-meadows": ["Casa Meadows Goa"],
  "harbor-court": ["Harbour Court", "Harbor Court Vagator"],
  "the-plix-villa": ["The Plix Villa Goa"],
  "morjim-pride": ["Morjim Pride Goa"],
  "vivenda-chico": ["Chico", "Chico Estate", "Vivenda Chico Goa"],
  "the-plix-resort-morjim": ["The Plix Resort", "Plix Resort", "Plex Resort", "Plex Resort Goa"],
  "villa-madera": ["Villa Madera Goa"],
  "casa-serenita": ["Casa Serenita Goa"],
};
export function propertyAlternateNames(p: Property): string[] {
  return ALTERNATE_NAMES[p.slug] ?? [];
}

// The one natural on-page sentence Hard Rule 1 allows for spelling/aka
// variants — only the real "also searched as" names from the table above
// (never the plain "<Name> Goa" entries, which aren't variants of the name,
// just a qualifier), and only when there's at least one. Deliberately not
// rendered for every property: Casa Meadows, Morjim Pride, Villa Madera,
// The Plix Villa and Casa Serenita have no true spelling/aka variant in the
// brief's table, so they get no sentence rather than an invented one.
const SEARCH_VARIANT_MENTIONS: Record<string, string[]> = {
  "casa-marina": ["Marina Villas by The Plix"],
  "casa-moana": ["Casa Moyon", "Moana Casa"],
  "harbor-court": ["Harbour Court"],
  "vivenda-chico": ["Chico", "Chico Estate"],
  "the-plix-resort-morjim": ["The Plix Resort", "Plex Resort"],
};
export function propertySearchVariantSentence(p: Property): string | undefined {
  const names = SEARCH_VARIANT_MENTIONS[p.slug];
  if (!names || names.length === 0) return undefined;
  const list =
    names.length === 1
      ? names[0]
      : `${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}`;
  return `Also searched as ${list}.`;
}

// Owner-confirmed: these properties' pools are shared, never exclusive-use
// for one booking — harbor-court/the-plix-resort-morjim/morjim-pride are
// multi-room resorts where the pool is shared by every room; villa-madera
// is a whole-villa booking whose pool is shared with the wider property
// compound, not private to the booking either. Whatever pool tag the DB
// row or plix.ts carries is displayed as SHARED_POOL_TAG (see
// normalizePoolTags, applied to every property list in properties-data.ts).
export const SHARED_POOL_SLUGS: ReadonlySet<string> = new Set([
  "harbor-court",
  "the-plix-resort-morjim",
  "morjim-pride",
  "villa-madera",
]);
export const SHARED_POOL_TAG = "Swimming Pool (shared)";

// Owner-confirmed: Vivenda Chico's rooms also book individually, so its pool
// is private only when the whole bungalow is booked. It stays in the
// private-pool collection (PRIVATE_POOL_SLUGS) with this qualified label.
export const CONDITIONAL_PRIVATE_POOL_TAGS: Record<string, string> = {
  "vivenda-chico": "Private pool (when booking the whole bungalow)",
};

/** The pool label to show for a property on cards, or undefined if it has no pool. */
export function poolDisplayLabel(p: { slug: string; amenity_tags: string[] }): string | undefined {
  if (!p.amenity_tags.some((t) => /pool/i.test(t))) return undefined;
  if (SHARED_POOL_SLUGS.has(p.slug)) return SHARED_POOL_TAG;
  return CONDITIONAL_PRIVATE_POOL_TAGS[p.slug] ?? "Private Pool";
}

export function normalizePoolTags<T extends { slug: string; amenity_tags: string[] }>(p: T): T {
  const label = SHARED_POOL_SLUGS.has(p.slug)
    ? SHARED_POOL_TAG
    : CONDITIONAL_PRIVATE_POOL_TAGS[p.slug];
  if (!label) return p;
  const tags = p.amenity_tags.map((t) => (/pool/i.test(t) ? label : t));
  return { ...p, amenity_tags: Array.from(new Set(tags)) };
}

// "private pool" only where amenity_tags says so explicitly, except The Plix
// Villa: its own name ("...Luxury Private Pool Villa") and description both
// independently assert a private pool, while its amenity_tags still says
// only "Swimming Pool" — a real data gap (flagged for the owner), not a
// guess, since two other fields on the same property already say it.
// Exported as the single source of truth for "private pool" vs "shared
// pool" vs "no pool" wherever that fact is shown — the key facts strip,
// this intro paragraph, and nowhere else should each independently guess.
export function poolWord(p: Property): string {
  if (SHARED_POOL_SLUGS.has(p.slug)) return "shared swimming pool";
  const conditional = CONDITIONAL_PRIVATE_POOL_TAGS[p.slug];
  if (conditional) return conditional.toLowerCase();
  if (p.amenity_tags.includes("Private Pool") || p.slug === "the-plix-villa") return "private pool";
  if (p.amenity_tags.some((t) => t.toLowerCase().includes("pool"))) return "pool";
  return "";
}

// p.name stripped of any " - <marketing tail>" suffix ("Vivenda Chico - 8 BHK
// Heritage Bungalow" -> "Vivenda Chico"), except when that tail is itself the
// property's own location ("The Plix Resort - Morjim"), which is part of the
// name, not a descriptor to drop. Shared by schemaBrandName (schema name)
// and propertyIntroParagraph (on-page intro) so both reference the same
// short form instead of two independently-hand-typed near-duplicates.
function propertyShortName(p: Property): string {
  const [head, tail] = p.name.split(" - ").map((x) => x.trim());
  if (!tail) return p.name;
  return tail === p.location ? `${head} - ${tail}` : head!;
}

// "<Short Name> by The Plix", skipped when the short name already starts
// with "The Plix" ("The Plix Villa by The Plix" would be redundant).
function withBrandSuffix(shortName: string): string {
  return /^the plix/i.test(shortName) ? shortName : `${shortName} by The Plix`;
}

// Phase 1's required above-the-fold intro sentence — generated from data
// (name, location, bedrooms/rooms, max_guests, pool type), never hand-typed
// per property, so it can never drift from what's actually true. Deliberately
// separate from p.description (the longer marketing copy further down the
// page): Google's snippet-selection logic most often pulls from the first
// paragraph after an <h1>, so this one exists specifically to state "official
// website of <Name>" as plainly as possible, in under 50 words.
export function propertyIntroParagraph(p: Property): string {
  const pool = poolWord(p);
  const poolPhrase = pool ? `, with a ${pool}` : "";
  const isResort = RESORT_SLUGS.has(p.slug);
  const article = !isResort && p.bedrooms === 8 ? "an" : "a";
  const unitPhrase = isResort ? `${p.bedrooms}-room resort` : `${p.bedrooms} BHK villa`;
  return `${withBrandSuffix(propertyShortName(p))} is ${article} ${unitPhrase} in ${p.location}, Goa, sleeping up to ${p.max_guests} guests${poolPhrase}.`;
}

// "<Short Name> by The Plix" for the schema name: p.name carries a marketing
// suffix for some properties ("Vivenda Chico - 8 BHK Heritage Bungalow"), so
// only the part before " - " is used. Names that already start with "The
// Plix" are left as-is rather than becoming "The Plix Villa by The Plix".
function schemaBrandName(p: Property): string {
  return withBrandSuffix(propertyShortName(p));
}

export function vacationRentalJsonLd(p: Property, reviews: ReviewData[] = []) {
  const schema: Record<string, unknown> = {
    "@context": "https://schema.org",
    // A plain string, not an array — Google's own Rich Results test only
    // recognizes a single string @type here; ["LodgingBusiness","VacationRental"]
    // is valid schema.org but silently fails that check. "VacationRental"
    // for a whole-villa property, "Resort" (itself a LodgingBusiness
    // subtype, already used below for the enclave containedInPlace entity)
    // for the 3 multi-room resort properties — both more specific than the
    // generic "LodgingBusiness" this emitted everywhere before. seo-audit.mjs
    // updated to match (accepts any of these, not just a literal match).
    "@type": propertySchemaType(p),
    "@id": `${SITE_URL}/properties/${p.slug}#lodging`,
    name: schemaBrandName(p),
    alternateName: propertyAlternateNames(p),
    description: p.description,
    url: `${SITE_URL}/properties/${p.slug}`,
    // Full resolved gallery, not just the single OG cover shot — an LLM/AI
    // Overview citing this entity gets the whole set of real photos to
    // ground an answer in, not one image standing in for the property.
    image: resolveImages(p.image_keys).map((src) => `${SITE_URL}${src}`),
    telephone: SITE_PHONE_1,
    email: SITE_EMAIL,
    checkinTime: "14:00",
    checkoutTime: "11:00",
    // The brand entity every property belongs to — same @id as brandJsonLd's
    // own entity (rendered once, homepage-only), so this points back to that
    // one Organization instead of asserting a second, unlinked one.
    parentOrganization: {
      "@type": "Organization",
      "@id": `${SITE_URL}/#business`,
      name: "The Plix Goa",
      url: SITE_URL,
    },
    // A real range, not an open-ended "+": there's no max_price field in
    // the data model (no property has ever had one), so the upper bound is
    // derived the same way the website's own seasonal peak pricing tends to
    // land — roughly 1.5x the base rate — rather than left unbounded.
    priceRange: `₹${p.base_price.toLocaleString("en-IN")} - ₹${Math.round(p.base_price * 1.5).toLocaleString("en-IN")}`,
    numberOfRooms: p.bedrooms,
    numberOfBedrooms: p.bedrooms,
    occupancy: { "@type": "QuantitativeValue", maxValue: p.max_guests },
    amenityFeature: p.amenity_tags.map((a) => ({
      "@type": "LocationFeatureSpecification",
      name: a,
      value: true,
    })),
    address: {
      "@type": "PostalAddress",
      streetAddress: PROPERTY_STREET_ADDRESSES[p.slug] ?? p.location,
      addressLocality: p.location,
      addressRegion: "Goa",
      postalCode: LOCATION_POSTAL_CODES[p.location] ?? "403509",
      addressCountry: "IN",
    },
    geo:
      p.latitude && p.longitude
        ? {
            "@type": "GeoCoordinates",
            latitude: p.latitude,
            longitude: p.longitude,
          }
        : undefined,
    // A Brand sub-entity, not Organization — schema.org keeps these types
    // distinct, so this carries no @id/url and can't be conflated with the
    // parentOrganization entity above.
    brand: { "@type": "Brand", name: "The Plix" },
  };

  // hasMap/sameAs only when a real Google Maps URL exists for this specific
  // property — most are derived from that property's own Google-issued CID
  // (decoded from the hex pair already embedded in google_maps_embed_url,
  // e.g. "!1s0x...%3A0x8fe453355360f281!2sMarina...", which Google only
  // generates for a place that actually exists in its database under that
  // name), not invented. Two properties (Villa Madera, Casa Serenita) have
  // no CID in their embed data, so their google_maps_url is a coordinate
  // link instead — still real and accurate, just not tied to a specific
  // verified listing the way the CID-based ones are.
  // Listing-site sameAs values start empty (see listing-links.ts) until the
  // owner fills in a real Airbnb/Agoda/Booking URL for this property —
  // spread in only when actually set, same "never a guessed/placeholder
  // URL" rule as the rest of this function.
  const listingLinks = PROPERTY_LISTING_LINKS[p.slug] ?? {};
  const mapsUrl = listingLinks.googleMaps ?? p.google_maps_url;
  const sameAs = [mapsUrl, listingLinks.airbnb, listingLinks.agoda, listingLinks.booking, listingLinks.instagram].filter(
    (url): url is string => Boolean(url),
  );
  if (mapsUrl) {
    schema["hasMap"] = mapsUrl;
  }
  if (sameAs.length > 0) {
    schema["sameAs"] = sameAs;
  }

  // Keyed lookup rather than a hardcoded slug check: Property.enclave is
  // currently only ever "Marina Villas by The Plix" (Casa Marina, Casa Moana,
  // Casa Meadows — one shared Google Business Profile, one compound), but an
  // enclave name with no entry here simply gets no containedInPlace, rather
  // than being stamped with the wrong compound's @id/map link.
  const enclaveEntity = p.enclave ? ENCLAVE_ENTITIES[p.enclave] : undefined;
  if (p.enclave && enclaveEntity) {
    // "Resort" (a real schema.org LodgingBusiness subtype) is
    // more specific than the compound's own entities.json self-declaration
    // (LodgingBusiness) — deliberately not changed there to match, since
    // Google's rich-results check keys off a literal "LodgingBusiness"
    // string (see the @type comment above) and entities.json isn't linked
    // from any page anyway.
    schema["containedInPlace"] = {
      "@type": "Resort",
      "@id": enclaveEntity.id,
      name: p.enclave,
      hasMap: enclaveEntity.hasMap,
    };
  }

  // Ratings in structured data must come from genuine, checkable reviews.
  // Only a real rating on an external profile (trust-config.ts
  // REAL_RATING_SOURCES — the same source the visible PropertyRatingBadge
  // uses) is emitted. The on-site review text (REVIEWS / PROPERTY_REVIEWS)
  // is not verified guest data, so it is never published as aggregateRating
  // or Review markup.
  const realRating = REAL_RATING_SOURCES[p.slug];
  if (realRating) {
    schema["aggregateRating"] = {
      "@type": "AggregateRating",
      ratingValue: realRating.rating.toFixed(1),
      reviewCount: String(realRating.reviewCount),
      bestRating: "5",
      worstRating: "1",
    };
  }
  void reviews;

  return schema;
}

export function blogPostingJsonLd(input: {
  title: string;
  excerpt: string;
  coverImage: string;
  author: string;
  publishedAt: string;
  modifiedAt?: string | null | undefined;
  url: string;
}) {
  return {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: input.title,
    description: input.excerpt,
    image: input.coverImage,
    author: { "@type": "Organization", name: input.author },
    datePublished: input.publishedAt,
    dateModified: input.modifiedAt ?? input.publishedAt,
    mainEntityOfPage: input.url,
    publisher: {
      "@type": "Organization",
      name: SITE_NAME,
      logo: { "@type": "ImageObject", url: `${SITE_URL}/Plix_Transparent_(1).png` },
    },
  };
}

export function collectionPageJsonLd(input: {
  name: string;
  description: string;
  url: string;
  items: { name: string; url: string }[];
  datePublished?: string;
  dateModified?: string;
  withPublisher?: boolean;
}) {
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: input.name,
    description: input.description,
    url: input.url,
    ...(input.datePublished ? { datePublished: input.datePublished } : {}),
    ...(input.dateModified ? { dateModified: input.dateModified } : {}),
    ...(input.withPublisher ? { publisher: PUBLISHER_ORGANIZATION } : {}),
    mainEntity: {
      "@type": "ItemList",
      itemListElement: input.items.map((item, i) => ({
        "@type": "ListItem",
        position: i + 1,
        name: item.name,
        url: item.url,
      })),
    },
  };
}

// schema.org "Blog" for the /blog index — the type validators and crawlers
// look for on a blog's root page (CollectionPage alone doesn't satisfy
// them). blogPost lists the most recent articles as lightweight stubs, so
// the list of posts the old CollectionPage/ItemList block carried isn't lost.
export function blogJsonLd(input: { posts: { name: string; url: string }[] }) {
  return {
    "@context": "https://schema.org",
    "@type": "Blog",
    name: "The Plix Goa Travel & Luxury Villa Guides",
    description: "Expert travel guides, local Goa recommendations, and villa booking insights.",
    url: `${SITE_URL}/blog`,
    publisher: PUBLISHER_ORGANIZATION,
    blogPost: input.posts.map((post) => ({
      "@type": "BlogPosting",
      headline: post.name,
      url: post.url,
    })),
  };
}

const PARTNER_SERVICE_ID = `${SITE_URL}/partner#service`;

// The villa / vacation-rental management service offered to property
// owners on /partner. Provider points back to brandJsonLd's entity by @id.
export function partnerServiceJsonLd(services: { title: string; body: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "Service",
    "@id": PARTNER_SERVICE_ID,
    name: "Villa & Vacation Rental Property Management in Goa",
    alternateName: [
      "Villa management Goa",
      "Property management company in Goa",
      "Holiday home management Goa",
      "Airbnb management Goa",
    ],
    serviceType: "Vacation rental property management",
    description:
      "End-to-end management of private villas, holiday homes and boutique resorts in Goa for property owners: guest bookings across direct and Airbnb channels, dynamic pricing, housekeeping, maintenance, on-ground staff and monthly owner payouts.",
    url: `${SITE_URL}/partner`,
    provider: { "@type": "Organization", "@id": `${SITE_URL}/#business` },
    areaServed: [
      { "@type": "State", name: "Goa" },
      ...["Vagator", "Anjuna", "Assagao", "Morjim", "Siolim", "Candolim", "Calangute"].map((name) => ({
        "@type": "Place",
        name: `${name}, Goa`,
      })),
    ],
    audience: { "@type": "Audience", audienceType: "Villa and holiday home owners" },
    hasOfferCatalog: {
      "@type": "OfferCatalog",
      name: "Property management services",
      itemListElement: services.map((s) => ({
        "@type": "Offer",
        itemOffered: { "@type": "Service", name: s.title, description: s.body },
      })),
    },
  };
}

export function faqPageJsonLd(faqs: { q: string; a: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a },
    })),
  };
}

export function breadcrumbJsonLd(items: { name: string; url: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: item.name,
      item: `${SITE_URL}${item.url}`,
    })),
  };
}

export function jsonLdScript(data: object): string {
  return JSON.stringify(data);
}

// Combines multiple schema objects into a single <script> via @graph — the
// standard way to describe more than one related entity on a page without
// emitting a separate <script type="application/ld+json"> per entity. Each
// item's own "@context" is stripped since only one belongs at the top level.
export function jsonLdGraphScript(...schemas: Record<string, unknown>[]): string {
  return JSON.stringify({
    "@context": "https://schema.org",
    "@graph": schemas.map(({ "@context": _context, ...rest }) => rest),
  });
}
