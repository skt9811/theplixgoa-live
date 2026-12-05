import { Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { PropertyCard } from "@/components/plix/property-card";
import { propertiesQuery, usePropertiesLiveRefresh } from "@/lib/plix-queries";
import { isMultiRoomProperty } from "@/lib/rates";
import type { Property } from "@/lib/plix";
import {
  SITE_URL,
  SITE_NAME,
  SITE_PHONE_1,
  canonicalUrl,
  collectionPageJsonLd,
  breadcrumbJsonLd,
  faqPageJsonLd,
  jsonLdScript,
} from "@/lib/seo";

// Size/type collections (/stays/3bhk-villas, /stays/4bhk-5bhk-villas,
// /stays/boutique-resorts). Each one filters the same live property list the
// rest of the site uses, so a property only appears here if its own page
// agrees (bedroom count, whole villa vs multi-room resort). The older
// collections (private pool, large groups, pet friendly) keep their own
// hand-written route files.

export type StayCollection = {
  path: "/stays/3bhk-villas" | "/stays/4bhk-5bhk-villas" | "/stays/boutique-resorts";
  idPrefix: string;
  crumb: string;
  title: string;
  description: string;
  eyebrow: string;
  h1: string;
  intro: string;
  noun: [string, string];
  filter: (p: Property) => boolean;
  faqs: (items: Property[]) => { q: string; a: string }[];
};

function listNames(names: string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

// Live names can carry a listing suffix ("The Plix Villa - 3 BHK Luxury
// Private Pool Villa"); the FAQ text only wants the villa's own name.
function where(items: Property[]): string {
  return listNames(items.map((p) => `${p.name.split(" - ")[0]!.trim()} (${p.location})`));
}

const BOOK_DIRECT = `Book on theplixgoa.com or call our concierge on ${SITE_PHONE_1} for the best direct rate, with no OTA commission.`;

export const STAY_COLLECTIONS = {
  threeBhk: {
    path: "/stays/3bhk-villas",
    idPrefix: "three-bhk",
    crumb: "3BHK Villas",
    title: "3BHK Villas in North Goa with Pool – Book Direct | The Plix",
    description:
      "3BHK villas in North Goa for families and groups of 6 to 9: pool villas in Anjuna, Assagao and Vagator. Photos, FAQs and the best direct rate.",
    eyebrow: "Three bedrooms",
    h1: "3BHK Villas in North Goa",
    intro:
      "Three-bedroom villas from The Plix Goa in Anjuna, Assagao and Vagator, sized for a family or a group of friends. Every one has a pool, air-conditioned bedrooms and housekeeping, and books direct with zero OTA fees.",
    noun: ["3BHK villa", "3BHK villas"],
    filter: (p) => p.bedrooms === 3 && !isMultiRoomProperty(p.slug),
    faqs: (items) => [
      {
        q: "Which 3BHK villas in Goa does The Plix have?",
        a: items.length
          ? `${where(items)}. Each property page lists its exact guest limit, pool and amenities.`
          : "Message our team with your dates and we'll share which 3BHK villas are free.",
      },
      {
        q: "How many guests can stay in a 3BHK villa?",
        a: "Each of our 3BHK villas takes up to 9 guests. The exact limit is on each villa's page and in the booking form.",
      },
      {
        q: "Do the 3BHK villas have a private pool?",
        a: "Casa Marina, The Plix Villa and Casa Serenita have private pools. Villa Madera has a pool shared within its small enclave; its page says so.",
      },
      { q: "How do I get the best rate?", a: BOOK_DIRECT },
    ],
  },
  fourFiveBhk: {
    path: "/stays/4bhk-5bhk-villas",
    idPrefix: "four-five-bhk",
    crumb: "4BHK & 5BHK Villas",
    title: "4BHK & 5BHK Private Pool Villas in Anjuna, Goa | The Plix",
    description:
      "4BHK and 5BHK private pool villas in Anjuna, North Goa for big families and groups. Casa Moana and Casa Meadows: photos, FAQs, best direct rate.",
    eyebrow: "Four and five bedrooms",
    h1: "4BHK & 5BHK Villas in Goa",
    intro:
      "Larger private pool villas from The Plix Goa in Anjuna, a short drive from Anjuna and Vagator beaches. Built for family reunions, celebrations and friend groups who want one house, one pool and no strangers.",
    noun: ["4BHK–5BHK villa", "4BHK–5BHK villas"],
    filter: (p) => (p.bedrooms === 4 || p.bedrooms === 5) && !isMultiRoomProperty(p.slug),
    faqs: (items) => [
      {
        q: "Which 4BHK and 5BHK villas does The Plix have in Goa?",
        a: items.length
          ? `${where(items)}, each with its own private pool.`
          : "Message our team with your dates and we'll share which large villas are free.",
      },
      {
        q: "Is there anything bigger than 5 bedrooms?",
        a: "Yes. Vivenda Chico in Candolim is an 8-room heritage group villa, and our Large Group Stays page lists every property for 12 guests or more.",
      },
      {
        q: "Can we host a small celebration at the villa?",
        a: "Tell us the occasion and guest count when you enquire. House rules on music and visitors differ by villa, and our team confirms before you book.",
      },
      { q: "How do I get the best rate?", a: BOOK_DIRECT },
    ],
  },
  boutiqueResorts: {
    path: "/stays/boutique-resorts",
    idPrefix: "boutique-resorts",
    crumb: "Boutique Resorts",
    title: "Boutique Resorts in North Goa: Vagator & Morjim | The Plix",
    description:
      "Boutique pool resorts in Vagator and Morjim, North Goa. Book a single room or the whole resort direct with The Plix Goa: photos, FAQs, best rate.",
    eyebrow: "Room by room",
    h1: "Boutique Resorts in North Goa",
    intro:
      "Small resorts from The Plix Goa in Vagator and Morjim where you book by the room: a couple's beach break, or every room for a wedding party or offsite. Each has a pool and on-site staff, and books direct with zero OTA fees.",
    noun: ["boutique resort", "boutique resorts"],
    filter: (p) => isMultiRoomProperty(p.slug) && p.slug !== "vivenda-chico",
    faqs: (items) => [
      {
        q: "Which boutique resorts does The Plix run in Goa?",
        a: items.length
          ? `${where(items)}.`
          : "Message our team with your dates and we'll share which resorts have rooms free.",
      },
      {
        q: "Can I book just one room?",
        a: "Yes. Choose the number of rooms in the booking form on the resort's page. For a full buyout, message or call our team.",
      },
      {
        q: "Are the resorts close to the beach?",
        a: "Harbor Court is in Vagator, and The Plix Resort and Morjim Pride are near Morjim Beach. Each page lists the drive time to nearby beaches.",
      },
      { q: "How do I get the best rate?", a: BOOK_DIRECT },
    ],
  },
} satisfies Record<string, StayCollection>;

const ALL_COLLECTION_LINKS = [
  { to: "/stays/private-pool-villas", label: "Private Pool Villas" },
  { to: "/stays/3bhk-villas", label: "3BHK Villas" },
  { to: "/stays/4bhk-5bhk-villas", label: "4BHK & 5BHK Villas" },
  { to: "/stays/boutique-resorts", label: "Boutique Resorts" },
  { to: "/stays/large-groups", label: "Large Group Villas" },
  { to: "/stays/pet-friendly-villas", label: "Pet-Friendly Villas" },
  { to: "/stays", label: "All Stays" },
] as const;

/** Which size/type collection a property belongs to, for its own page's links. */
export function collectionForProperty(p: Pick<Property, "slug" | "bedrooms">): StayCollection | null {
  const all = Object.values(STAY_COLLECTIONS) as StayCollection[];
  return all.find((c) => c.filter(p as Property)) ?? null;
}

export function stayCollectionLoaderData(c: StayCollection, properties: Property[]) {
  return { items: properties.filter(c.filter).map((p) => ({ name: p.name, slug: p.slug })) };
}

export function stayCollectionHead(c: StayCollection, items: { name: string; slug: string }[], properties: Property[]) {
  const url = `${SITE_URL}${c.path}`;
  const schema = collectionPageJsonLd({
    name: c.title,
    description: c.description,
    url,
    items: items.map((p) => ({ name: p.name, url: `${SITE_URL}/properties/${p.slug}` })),
  });
  const breadcrumbs = breadcrumbJsonLd([
    { name: "Home", url: "/" },
    { name: "Stays", url: "/stays" },
    { name: c.crumb, url: c.path },
  ]);
  const listed = properties.filter((p) => items.some((i) => i.slug === p.slug));
  return {
    meta: [
      { title: c.title },
      { name: "description", content: c.description },
      { name: "robots", content: "index, follow, max-image-preview:large" },
      { property: "og:title", content: c.title },
      { property: "og:description", content: c.description },
      { property: "og:type", content: "website" },
      { property: "og:url", content: url },
      { property: "og:site_name", content: SITE_NAME },
      { property: "og:image", content: `${SITE_URL}/og-home.jpg` },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: c.title },
      { name: "twitter:description", content: c.description },
      { name: "twitter:image", content: `${SITE_URL}/og-home.jpg` },
    ],
    links: [{ rel: "canonical", href: canonicalUrl(c.path) }],
    scripts: [
      { type: "application/ld+json", id: `${c.idPrefix}-collection-jsonld`, children: jsonLdScript(schema) },
      { type: "application/ld+json", id: `${c.idPrefix}-breadcrumb-jsonld`, children: jsonLdScript(breadcrumbs) },
      { type: "application/ld+json", id: `${c.idPrefix}-faq-jsonld`, children: jsonLdScript(faqPageJsonLd(c.faqs(listed))) },
    ],
  };
}

export function StayCollectionPage({ collection: c }: { collection: StayCollection }) {
  const { data: properties } = useSuspenseQuery(propertiesQuery());
  usePropertiesLiveRefresh();
  const items = properties.filter(c.filter);
  const faqs = c.faqs(items);
  const headingId = `${c.idPrefix}-faq-heading`;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 pb-24 md:px-6 md:pb-12">
      <nav className="text-sm text-muted-foreground">
        <Link to="/stays" className="hover:text-primary">
          Stays
        </Link>
        <span className="px-2">/</span>
        <span className="text-foreground">{c.crumb}</span>
      </nav>

      <header className="mt-4">
        <p className="text-xs font-semibold uppercase tracking-[0.28em] text-primary">{c.eyebrow}</p>
        <h1 className="mt-3 text-3xl font-semibold text-navy md:text-4xl">{c.h1}</h1>
        <p className="mt-3 max-w-2xl leading-relaxed text-muted-foreground">{c.intro}</p>
      </header>

      <section className="mt-10">
        <h2 className="text-2xl font-semibold text-navy">
          {items.length} {items.length === 1 ? c.noun[0] : c.noun[1]}
        </h2>
        {items.length === 0 ? (
          <div className="mt-6 rounded-2xl border border-dashed border-border p-12 text-center text-muted-foreground">
            Message us with your dates and we'll suggest the closest match.
            <Link to="/stays" className="mt-3 block font-medium text-primary hover:underline">
              Browse all stays
            </Link>
          </div>
        ) : (
          <div className="mt-6 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {items.map((p) => (
              <PropertyCard key={p.id} property={p} />
            ))}
          </div>
        )}
      </section>

      <section className="mt-16 max-w-3xl" aria-labelledby={headingId}>
        <h2 id={headingId} className="text-2xl font-semibold text-navy">
          {c.crumb}: FAQs
        </h2>
        <dl className="mt-6 divide-y divide-border rounded-2xl border border-border bg-card">
          {faqs.map((f) => (
            <div key={f.q} className="p-5">
              <dt className="font-semibold text-foreground">{f.q}</dt>
              <dd className="mt-2 text-sm leading-relaxed text-muted-foreground">{f.a}</dd>
            </div>
          ))}
        </dl>
      </section>

      <MoreCollections current={c.path} />
    </div>
  );
}

/** "More collections" chips, shared by every /stays/* collection page. */
export function MoreCollections({ current }: { current: string }) {
  return (
    <section className="mt-16">
      <h2 className="text-xs font-semibold uppercase tracking-[0.28em] text-primary">More collections</h2>
      <div className="mt-4 flex flex-wrap gap-2">
        {ALL_COLLECTION_LINKS.filter((l) => l.to !== current).map((l) => (
          <Link
            key={l.to}
            to={l.to}
            className="rounded-full border border-border bg-card px-4 py-2 text-sm text-foreground/80 transition-colors hover:bg-accent hover:text-accent-foreground"
          >
            {l.label}
          </Link>
        ))}
      </div>
    </section>
  );
}
