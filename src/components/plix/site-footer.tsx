import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowUp, Facebook, Instagram, MessageCircle } from "lucide-react";
import { ObfuscatedEmail } from "@/components/plix/obfuscated-email";
import { whatsappLink, SITE_ADDRESS_LINE } from "@/lib/seo";
import { PROPERTIES } from "@/lib/plix";
import { locationSlug } from "@/lib/locations";
import { fetchSiteConfig, type SiteConfig } from "@/lib/site-config";
import { trackEvent, trackFunnelEvent } from "@/lib/gtag";
import { trackLeadClick } from "@/lib/lead-tracker";

const DESTINATIONS = ["Vagator", "Assagao", "Morjim", "Candolim", "Anjuna"];
const COLLECTIONS = [
  { label: "All Properties", to: "/stays" as const },
  { label: "Private Pool Villas", to: "/stays/private-pool-villas" as const },
  { label: "Large Group Stays", to: "/stays/large-groups" as const },
  { label: "Pet-Friendly Villas", to: "/stays/pet-friendly-villas" as const },
];
const ABOUT = [
  { label: "About Us", to: "/about" as const },
  { label: "List Your Property", to: "/partner" as const },
  { label: "Blog", to: "/blog" as const },
];
// Terms/Privacy live in the legal bar at the bottom, so not repeated here.
const SUPPORT = [
  { label: "Contact Us", to: "/contact" as const },
  { label: "FAQs", to: "/faq" as const },
  { label: "Cancellation Policy", to: "/cancellation" as const },
];
const colTitle = "text-xs font-semibold uppercase tracking-[0.22em] text-neutral-500";
const footLink = "w-fit text-neutral-300 transition-colors hover:text-white";

/** `fabsOnly`: just the floating WhatsApp / back-to-top buttons (the homepage has its own footer). */
export function SiteFooter({ fabsOnly = false }: { fabsOnly?: boolean } = {}) {
  const [config, setConfig] = useState<SiteConfig | null>(null);
  const [showBackToTop, setShowBackToTop] = useState(false);

  useEffect(() => {
    void fetchSiteConfig().then(setConfig);
  }, []);

  useEffect(() => {
    function onStorageChange() {
      void fetchSiteConfig().then(setConfig);
    }
    window.addEventListener("storage", onStorageChange);
    return () => window.removeEventListener("storage", onStorageChange);
  }, []);

  useEffect(() => {
    function onScroll() {
      setShowBackToTop(window.scrollY > 500);
    }
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const phone1 = config?.contact_phone1 || "+91-9009800809";
  const phone2 = config?.contact_phone2 || "+91-9718913248";
  const whatsapp = config?.whatsapp_number || "919009800809";
  const facebook = config?.social_facebook || "https://www.facebook.com/theplixgoa";
  const instagram = config?.social_instagram || "https://www.instagram.com/theplixgoa";

  return (
    <>
      {!fabsOnly && (
      <footer className="bg-neutral-900 text-neutral-300">
        <div className="mx-auto max-w-7xl px-4 py-12 md:px-6">
          {/* Header row */}
          <div className="flex flex-col items-center justify-between gap-6 border-b border-white/15 pb-10 sm:flex-row">
            <Link to="/" aria-label="The Plix Goa home">
              <img
                src="/plix-logo-wide.png"
                alt="The Plix Goa"
                width={410}
                height={210}
                className="h-14 w-auto object-contain brightness-0 invert"
              />
            </Link>
            <p className="font-serif text-3xl font-normal text-white md:text-4xl">
              Let's <span className="italic text-bronze">Escape.</span>
            </p>
          </div>

          {/* Main 3-column content */}
          <div className="grid gap-10 py-12 md:grid-cols-2 md:gap-12 lg:grid-cols-4">
            {/* Column 1 — company overview & transparency */}
            <div>
              <p className="max-w-sm text-sm leading-relaxed text-neutral-300">
                Luxury stays and boutique resorts across North Goa. Unmatched comfort, privacy, and
                elegance. Book your escape today.
              </p>
              <p className="mt-5 max-w-sm text-xs leading-relaxed text-neutral-500">
                The Plix Goa is proudly owned and operated by Plix Hospitality Private Limited, the
                parent company behind our hospitality services. Our business is GST-registered,
                ensuring transparency and compliance at every step.
              </p>
              <div className="mt-6 flex items-center gap-3">
                <a
                  href={facebook}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Facebook"
                  className="flex size-9 items-center justify-center rounded-full border border-white/20 text-neutral-300 transition-colors hover:border-bronze hover:text-bronze"
                >
                  <Facebook className="size-4" aria-hidden />
                </a>
                <a
                  href={instagram}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Instagram"
                  className="flex size-9 items-center justify-center rounded-full border border-white/20 text-neutral-300 transition-colors hover:border-bronze hover:text-bronze"
                >
                  <Instagram className="size-4" aria-hidden />
                </a>
                <a
                  href={whatsappLink(whatsapp)}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => {
                    trackFunnelEvent("click_whatsapp", { location: "footer_social" });
                    trackLeadClick({ channel: "whatsapp", intent: "general", ctaLocation: "footer_social" });
                  }}
                  aria-label="WhatsApp"
                  className="flex size-9 items-center justify-center rounded-full border border-white/20 text-neutral-300 transition-colors hover:border-bronze hover:text-bronze"
                >
                  <MessageCircle className="size-4" aria-hidden />
                </a>
              </div>
            </div>

            {/* Destinations + collections */}
            <div className="grid content-start gap-8">
              <div>
                <p className={colTitle}>Destinations</p>
                <div className="mt-4 grid gap-2.5 text-sm">
                  {DESTINATIONS.map((d) => (
                    <Link key={d} to="/locations/$slug" params={{ slug: locationSlug(d) }} className={footLink}>
                      Villas in {d}
                    </Link>
                  ))}
                </div>
              </div>
              <div>
                <p className={colTitle}>Top Collections</p>
                <div className="mt-4 grid gap-2.5 text-sm">
                  {COLLECTIONS.map((l) => (
                    <Link key={l.label} to={l.to} className={footLink}>
                      {l.label}
                    </Link>
                  ))}
                </div>
              </div>
            </div>

            {/* About + support */}
            <div className="grid content-start gap-8">
              <div>
                <p className={colTitle}>About</p>
                <div className="mt-4 grid gap-2.5 text-sm">
                  {ABOUT.map((l) => (
                    <Link key={l.label} to={l.to} onClick={l.to === "/partner" ? () => trackEvent("list_property_click", { source: "footer" }) : undefined} className={footLink}>
                      {l.label}
                    </Link>
                  ))}
                </div>
              </div>
              <div>
                <p className={colTitle}>Support</p>
                <div className="mt-4 grid gap-2.5 text-sm">
                  {SUPPORT.map((l) => (
                    <Link key={l.label} to={l.to} className={footLink}>
                      {l.label}
                    </Link>
                  ))}
                </div>
              </div>
            </div>

            {/* Column 4 — address & contact */}
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.22em] text-neutral-500">
                Address &amp; Contact
              </p>
              {/* <address> is the semantic element for the organization's
                  contact details (locality, phones, email). not-italic
                  undoes the browser's default italic styling for it. */}
              <address className="mt-4 grid gap-3 text-sm not-italic">
                <span className="text-neutral-300">
                  {SITE_ADDRESS_LINE}
                </span>
                <a
                  href={`tel:${phone1}`}
                  onClick={() => {
                    trackFunnelEvent("click_call", { location: "footer_reservations" });
                    trackLeadClick({ channel: "call", intent: "guest_booking", ctaLocation: "footer_reservations" });
                  }}
                  className="w-fit text-neutral-300 transition-colors hover:text-white"
                >
                  Reservations: {phone1}
                </a>
                <a
                  href={`tel:${phone2}`}
                  onClick={() => {
                    trackFunnelEvent("click_call", { location: "footer_enquiry" });
                    trackLeadClick({ channel: "call", intent: "general", ctaLocation: "footer_enquiry" });
                  }}
                  className="w-fit text-neutral-300 transition-colors hover:text-white"
                >
                  Enquiry: {phone2}
                </a>
                <ObfuscatedEmail className="w-fit text-neutral-300 transition-colors hover:text-white" />
              </address>
            </div>
          </div>

          {/* Every property, exact name as anchor text, on every page. */}
          <div className="border-t border-white/10 py-6">
            <p className={colTitle}>Our Properties</p>
            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm">
              {PROPERTIES.map((p) => (
                <Link key={p.id} to="/properties/$slug" params={{ slug: p.slug }} className={footLink}>
                  {p.name}
                </Link>
              ))}
            </div>
          </div>

          {/* Bottom bar */}
          {/* One row: credit left, legal links right. Right padding keeps the
              links clear of the floating WhatsApp button; bottom padding on
              phones does the same for its round icon. */}
          <div className="flex flex-col items-center justify-between gap-3 border-t border-white/15 pb-16 pt-6 text-center text-xs text-neutral-500 sm:flex-row sm:pb-0 sm:text-left md:pr-56">
            <p>
              © {new Date().getFullYear()} The Plix Goa · An initiative by{" "}
              <span className="font-semibold text-neutral-200">Plix Hospitality Private Limited</span>
            </p>
            <div className="flex shrink-0 items-center gap-5">
              <Link to="/privacy" className="transition-colors hover:text-white">
                Privacy Policy
              </Link>
              <Link to="/terms" className="transition-colors hover:text-white">
                Terms Of Services
              </Link>
            </div>
          </div>
        </div>
      </footer>
      )}

      {/* Floating action buttons — a single WhatsApp pill (not a separate
          circular FAB stacked behind it; that was a real duplicate this app
          used to render from two different components at once) plus the
          back-to-top button, both anchored bottom-right. */}
      {/* --sticky-cta-h: height of a page's own mobile bottom bar (e.g. the
          blog stay CTA), so these buttons sit above it rather than over it. */}
      {/* Side by side (not stacked), so nothing collides with the property
          page's "Plix AI" button, which sits directly above this row. */}
      <div className="plix-fabs fixed bottom-6 right-6 z-50 flex flex-row items-center gap-3 max-md:bottom-[calc(1.5rem+var(--sticky-cta-h,0px))] max-md:right-4">
        {showBackToTop && (
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
            aria-label="Back to top"
            className={`flex size-11 items-center justify-center rounded-full shadow-lg transition-transform hover:scale-105 ${fabsOnly ? "border border-[#C99E57]/50 bg-[#141712]/85 text-[#C99E57] backdrop-blur-md" : "bg-navy text-white"}`}
          >
            <ArrowUp className="size-4" aria-hidden />
          </button>
        )}
        <a
          href={whatsappLink(whatsapp, "Hi The Plix Goa, I have an inquiry regarding a booking.")}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => {
            trackFunnelEvent("click_whatsapp", { location: "floating_button" });
            trackLeadClick({ channel: "whatsapp", intent: "general", ctaLocation: "floating_button" });
          }}
          aria-label="Chat on WhatsApp"
          className="flex size-13 items-center justify-center gap-2 rounded-full bg-emerald-600 text-sm font-semibold text-white shadow-lg transition-transform hover:scale-105 md:size-auto md:px-4 md:py-3"
        >
          <svg viewBox="0 0 24 24" className="size-6 shrink-0 fill-white md:size-4" aria-hidden="true">
            <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.247-.694.247-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z" />
          </svg>
          <span className="hidden md:inline">Chat on WhatsApp</span>
        </a>
      </div>
    </>
  );
}
