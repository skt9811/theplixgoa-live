import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ChevronDown, Lock, RotateCw, TriangleAlert, X } from "lucide-react";
import type { PortalBooking } from "@/lib/portal-bookings-client";
import type { OccupancyByDate } from "@/lib/portal-occupancy";
import { portalFetch } from "@/lib/portal-native-session";
import { withTimeout } from "@/lib/capacitor-utils";
import { useOnlineStatusToast } from "@/lib/use-online-status";
import { PROPERTIES, formatINR } from "@/lib/plix";
import { PortalBottomNav, type PortalTab } from "@/components/plix/portal-bottom-nav";
import { PortalNotificationBell, type PortalAlert } from "@/components/plix/portal-notification-bell";
import { PortalHomeTab } from "@/components/plix/portal-home-tab";
import { PortalInventoryTab } from "@/components/plix/portal-inventory-tab";
import { PortalBookingTab } from "@/components/plix/portal-booking-tab";
import { PortalAnalyticsTab } from "@/components/plix/portal-analytics-tab";
import { PortalMenuTab } from "@/components/plix/portal-menu-tab";
import { PortalPullToRefresh } from "@/components/plix/portal-pull-to-refresh";
import { Skeleton } from "@/components/ui/skeleton";
import { hidePortalSplash } from "@/lib/portal-splash";
import { registerPushNotifications } from "@/lib/portal-push";

export const Route = createFileRoute("/portal/dashboard")({
  head: () => ({
    meta: [
      { title: "Partner Portal — The Plix Goa" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: PortalDashboardPage,
});

const NEW_BOOKING_POLL_MS = 30_000;

function tryPlayChime() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.2, ctx.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.5);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.5);
  } catch {
    // audio blocked (no user gesture yet, or unsupported) — the visual banner still shows
  }
}

function greetingWord(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Morning";
  if (hour < 17) return "Afternoon";
  return "Evening";
}

const DASHBOARD_CACHE_KEY = "cached_dashboard_data";
type CachedDashboard = {
  bookings: PortalBooking[];
  propertySlug: string;
  propertyName: string;
  role: "owner" | "admin" | "caretaker";
};

// Cold-start perceived latency: rather than always showing the skeleton
// until a real network round trip finishes, the last successfully-loaded
// dashboard is kept in localStorage and shown immediately, with a fresh
// fetch still running in the background to correct it. Read from a
// useEffect, not a useState lazy initializer — this route is server-
// rendered, and localStorage doesn't exist there, so a lazy initializer
// would make the client's first render disagree with what the server sent
// and produce exactly the hydration mismatch routes/portal/index.tsx's own
// auto-resume logic already hit and had to avoid the same way.
function readCachedDashboard(): CachedDashboard | null {
  try {
    const raw = localStorage.getItem(DASHBOARD_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedDashboard>;
    if (!Array.isArray(parsed.bookings) || !parsed.propertySlug || !parsed.role) return null;
    return parsed as CachedDashboard;
  } catch {
    return null;
  }
}

function writeCachedDashboard(data: CachedDashboard): void {
  try {
    localStorage.setItem(DASHBOARD_CACHE_KEY, JSON.stringify(data));
  } catch {
    // storage full/unavailable — the cache is a perf convenience, not a requirement
  }
}

function PortalDashboardPage() {
  const navigate = useNavigate();
  const [loaded, setLoaded] = useState(false);
  const [authed, setAuthed] = useState(true);
  const [bookings, setBookings] = useState<PortalBooking[]>([]);
  // Rooms booked per night, for the Inventory calendar (not cached: the live
  // load right after a cold start fills it in).
  const [roomOccupancy, setRoomOccupancy] = useState<{ totalRooms: number; byDate: OccupancyByDate }>({ totalRooms: 1, byDate: {} });
  const [propertySlug, setPropertySlug] = useState<string | null>(null);
  const [propertyName, setPropertyName] = useState<string>("Your Property");
  const [role, setRole] = useState<"owner" | "admin" | "caretaker" | null>(null);
  const [tab, setTab] = useState<PortalTab>("home");
  const [recentAlerts, setRecentAlerts] = useState<PortalAlert[]>([]);
  const [bannerAlert, setBannerAlert] = useState<PortalAlert | null>(null);
  const [focusBookingId, setFocusBookingId] = useState<string | null>(null);
  const seenBookingIds = useRef<Set<string> | null>(null);
  const pushRegistered = useRef(false);

  useOnlineStatusToast();

  // Reaching this component at all — whether via the raw cold-launch
  // redirect script, a client-side navigate() after a fresh sign-in, or a
  // direct reload while already signed in — means this is the correct
  // screen to show, so the native splash (see capacitor.config.ts's
  // launchAutoHide: false) can come down now rather than waiting on its own
  // data fetch below.
  useEffect(() => {
    void hidePortalSplash();
  }, []);

  // Show the last known-good dashboard immediately (still followed by the
  // real fetch below, which corrects it) rather than waiting on the network
  // for a skeleton to clear — see readCachedDashboard's own comment for why
  // this is a useEffect and not a lazy useState initializer.
  useEffect(() => {
    const cached = readCachedDashboard();
    if (!cached) return;
    setBookings(cached.bookings);
    setPropertySlug(cached.propertySlug);
    setPropertyName(cached.propertyName);
    setRole(cached.role);
    setLoaded(true);
  }, []);

  // Keeps the cache current after every real load, from whichever source
  // (initial mount, pull-to-refresh, a property switch, the booking-tab
  // "Create Reservation" refresh) produced it.
  useEffect(() => {
    if (!loaded || !propertySlug || !role) return;
    writeCachedDashboard({ bookings, propertySlug, propertyName, role });
  }, [loaded, bookings, propertySlug, propertyName, role]);

  // Admin isn't bound to one property — this is the client-side selector's
  // own state, sent as `?property=` on every portal API call. An owner's
  // requests never carry it: the server derives their property from the
  // session alone (see resolveEffectivePropertySlug), so nothing here can
  // let an owner see another property's data even if this were tampered with.
  // A genuine 401 (the server explicitly rejecting the token/cookie) is the
  // only thing that should ever navigate away — anything else (a network
  // blip, a 500, a malformed response) must render as a retryable error
  // *within* this page instead. Conflating the two used to mean any
  // non-auth failure left propertySlug null forever, which fell into the
  // same "Redirecting to login…" branch below even though authed was still
  // true and no navigation was actually happening — a confusing dead end
  // that looked like an unexplained bounce-back but wasn't one.
  const load = useCallback(
    async (forProperty?: string) => {
      try {
        const query = forProperty ? `?property=${encodeURIComponent(forProperty)}` : "";
        // Raced against a timeout, not just try/catch'd — a request that
        // never settles at all (no response, no rejection; the failure mode
        // a stripped/blocked cookie on Android's WebView produces) leaves a
        // plain `await fetch(...)` suspended forever, which try/catch/finally
        // does nothing for since neither branch is ever reached. Falls back
        // to null, which is handled below exactly like a failed fetch: the
        // retry screen (the `!propertySlug` branch further down), not an
        // indefinite skeleton.
        const res = await withTimeout<Response | null>(portalFetch(`/api/portal/bookings${query}`), 6000, null);
        if (!res) {
          toast.error("Dashboard is taking too long to load. Check your connection and try again.");
          return;
        }
        if (res.status === 401) {
          setAuthed(false);
          setLoaded(true);
          void navigate({ to: "/portal/login" });
          return;
        }
        if (!res.ok) return;
        const data = (await res.json()) as {
          bookings?: PortalBooking[];
          propertySlug?: string;
          role?: "owner" | "admin" | "caretaker";
          total_rooms?: number;
          occupancy?: OccupancyByDate;
        };
        setBookings(data.bookings ?? []);
        setRoomOccupancy({ totalRooms: data.total_rooms ?? 1, byDate: data.occupancy ?? {} });
        if (data.propertySlug) setPropertySlug(data.propertySlug);
        if (data.role) setRole(data.role);
      } catch {
        toast.error("Could not load bookings");
      } finally {
        setLoaded(true);
      }
    },
    [navigate],
  );

  useEffect(() => {
    void load();
    // Only on mount — switching properties re-fetches via handleSelectProperty below,
    // not this effect, so it doesn't need propertySlug/role in its deps.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load]);

  useEffect(() => {
    if (!propertySlug) return;
    const query = role === "admin" ? `?property=${encodeURIComponent(propertySlug)}` : "";
    portalFetch(`/api/portal/me${query}`)
      .then((res) => res.json())
      .then((data: { propertyName?: string; phone?: string }) => {
        if (data.propertyName) setPropertyName(data.propertyName);
        // Registers this device for push even when the login form was never
        // submitted this app-launch — a cold launch with an already-valid
        // stored session lands straight here (see routes/portal/index.tsx's
        // auto-resume redirect), so this is the only place that flow ever
        // learns the session is real and gets a chance to register. Deferred
        // a beat so it never competes with the dashboard's own critical-path
        // render/fetch for the main thread or the network on cold start —
        // registration a second late is invisible, a slower first paint isn't.
        if (!pushRegistered.current) {
          pushRegistered.current = true;
          window.setTimeout(() => void registerPushNotifications(data.phone), 1000);
        }
      })
      .catch(() => {});
  }, [propertySlug, role]);

  function handleSelectProperty(slug: string) {
    if (!slug || slug === propertySlug) return;
    setLoaded(false);
    seenBookingIds.current = null;
    setBannerAlert(null);
    setRecentAlerts([]);
    setPropertySlug(slug);
    void load(slug);
  }

  // In-app new-booking banner + notification bell history: purely
  // data-driven (no push infra needed) — poll while this screen is open and
  // diff booking IDs against the last fetch so a new punch-in or Razorpay
  // payment surfaces immediately.
  useEffect(() => {
    if (!propertySlug) return;
    const interval = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      const query = role === "admin" ? `?property=${encodeURIComponent(propertySlug)}` : "";
      portalFetch(`/api/portal/bookings${query}`)
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { bookings?: PortalBooking[]; total_rooms?: number; occupancy?: OccupancyByDate } | null) => {
          if (!data?.bookings) return;
          const currentIds = new Set(data.bookings.map((b) => b.id));
          if (seenBookingIds.current) {
            const fresh = data.bookings.filter((b) => !seenBookingIds.current!.has(b.id) && b.status !== "blocked");
            if (fresh.length > 0) {
              const newest = fresh[0]!;
              const alert: PortalAlert = { id: newest.id, guestName: newest.guest_name, amount: newest.booking_amount > 0 ? newest.booking_amount : null };
              setBannerAlert(alert);
              setRecentAlerts((prev) => [alert, ...prev].slice(0, 5));
              tryPlayChime();
            }
          }
          seenBookingIds.current = currentIds;
          setBookings(data.bookings);
          setRoomOccupancy({ totalRooms: data.total_rooms ?? 1, byDate: data.occupancy ?? {} });
        })
        .catch(() => {});
    }, NEW_BOOKING_POLL_MS);
    return () => window.clearInterval(interval);
  }, [propertySlug, role]);

  useEffect(() => {
    if (!loaded || seenBookingIds.current) return;
    seenBookingIds.current = new Set(bookings.map((b) => b.id));
  }, [loaded, bookings]);

  useEffect(() => {
    if (!bannerAlert) return;
    const timeout = window.setTimeout(() => setBannerAlert(null), 6000);
    return () => window.clearTimeout(timeout);
  }, [bannerAlert]);

  if (!loaded) {
    return (
      <div className="min-h-[100dvh] bg-[#f7f8fc] px-4 pb-24 pt-6" style={{ paddingTop: "env(safe-area-inset-top)" }}>
        <div className="mx-auto grid w-full max-w-lg gap-3 pt-6">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-7 w-48" />
          <Skeleton className="mt-4 h-28 w-full rounded-2xl" />
          <Skeleton className="h-64 w-full rounded-2xl" />
        </div>
      </div>
    );
  }

  if (!authed) {
    return (
      <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-3 bg-[#f7f8fc] text-slate-500">
        <Lock className="size-6 text-bronze" aria-hidden />
        <p className="text-sm">Redirecting to login…</p>
      </div>
    );
  }

  if (!propertySlug) {
    // Still authenticated — this is a failed/incomplete fetch, not a lost
    // session, so it gets a retry button here instead of silently landing
    // on the misleading "Redirecting to login…" screen above forever.
    return (
      <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-4 bg-[#f7f8fc] px-6 text-center text-slate-500">
        <TriangleAlert className="size-8 text-bronze" aria-hidden />
        <p className="text-sm">Couldn't load your dashboard. Check your connection and try again.</p>
        <button
          type="button"
          onClick={() => {
            setLoaded(false);
            void load();
          }}
          className="flex items-center gap-2 rounded-full bg-bronze px-6 py-3 text-sm font-semibold text-bronze-foreground"
        >
          <RotateCw className="size-4" aria-hidden />
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] bg-[#f7f8fc] px-4 pb-24 pt-6" style={{ paddingTop: "calc(env(safe-area-inset-top) + 1.5rem)" }}>
      {bannerAlert && (
        <div className="fixed inset-x-0 top-0 z-50 flex justify-center px-4" style={{ paddingTop: "env(safe-area-inset-top)" }}>
          <div className="mt-3 flex w-full max-w-lg items-center justify-between gap-3 rounded-2xl border border-slate-100 bg-white px-4 py-3 shadow-lg animate-in slide-in-from-top-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-bronze">New Booking Received</p>
              <p className="mt-0.5 text-sm text-slate-900">
                {bannerAlert.guestName}{bannerAlert.amount !== null ? ` · ${formatINR(bannerAlert.amount)}` : ""}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setBannerAlert(null)}
              aria-label="Dismiss"
              className="shrink-0 text-slate-400 hover:text-slate-600"
            >
              <X className="size-4" aria-hidden />
            </button>
          </div>
        </div>
      )}

      <div className="mx-auto w-full max-w-lg">
        <div
          className="relative z-10 rounded-3xl border border-slate-200/60 p-5"
          style={{ backgroundColor: "#F3F6FB" }}
        >
          <div className="pr-14">
            <h1 className="text-xl font-semibold tracking-tight text-slate-900">
              Good {greetingWord()}, {role === "admin" ? "Admin" : propertyName}
            </h1>
            <p className="mt-1 text-xs text-slate-500 md:text-sm">Manage your villas, booking &amp; earnings</p>
          </div>
          <div className="absolute right-5 top-5">
            <PortalNotificationBell
              alerts={recentAlerts}
              onDismiss={(id) => setRecentAlerts((prev) => prev.filter((a) => a.id !== id))}
            />
          </div>
        </div>

        {role === "admin" && (
          <label className="mt-4 flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-900 shadow-sm">
            <span className="shrink-0 text-slate-400">Property</span>
            <span className="relative flex-1">
              <select
                value={propertySlug}
                onChange={(e) => handleSelectProperty(e.target.value)}
                className="w-full appearance-none bg-transparent pr-6 font-semibold text-slate-900 outline-none"
              >
                {PROPERTIES.map((p) => (
                  <option key={p.slug} value={p.slug}>
                    {p.name}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-0 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
            </span>
          </label>
        )}

        <div className="mt-4">
          {tab === "home" && (
            <PortalPullToRefresh onRefresh={() => load(role === "admin" ? propertySlug : undefined)}>
              <PortalHomeTab
                propertySlug={propertySlug}
                bookings={bookings}
                onNavigateTab={setTab}
                onFocusBooking={setFocusBookingId}
                caretaker={role === "caretaker"}
              />
            </PortalPullToRefresh>
          )}
          {tab === "inventory" && (
            <PortalInventoryTab propertySlug={propertySlug} bookings={bookings} totalRooms={roomOccupancy.totalRooms} occupancy={roomOccupancy.byDate} role={role === "admin" ? "admin" : "owner"} caretaker={role === "caretaker"} />
          )}
          {tab === "booking" && (
            <PortalPullToRefresh onRefresh={() => load(role === "admin" ? propertySlug : undefined)}>
              <PortalBookingTab
                propertySlug={propertySlug}
                bookings={bookings}
                role={role === "admin" ? "admin" : "owner"}
                caretaker={role === "caretaker"}
                onCreated={() => load(role === "admin" ? propertySlug : undefined)}
                focusBookingId={focusBookingId}
                onFocusHandled={() => setFocusBookingId(null)}
              />
            </PortalPullToRefresh>
          )}
          {tab === "analytics" && role !== "caretaker" && (
            <PortalAnalyticsTab
              propertySlug={propertySlug}
              bookings={bookings}
              onNavigateTab={setTab}
              onFocusBooking={setFocusBookingId}
            />
          )}
          {tab === "menu" && (
            <PortalMenuTab propertySlug={propertySlug} propertyName={propertyName} role={role === "admin" ? "admin" : "owner"} bookings={bookings} />
          )}
        </div>
      </div>

      <PortalBottomNav active={tab} onChange={setTab} hideAnalytics={role === "caretaker"} />
    </div>
  );
}
