// Server-only. Guest mobile number + Call-button follow-up routes (wired in
// src/server.ts):
//   GET/POST /api/account/phone        — read / save the signed-in guest's mobile
//   POST     /api/leads/call-tap        — one Call tap, with whether the dialer opened
//   POST     /api/leads/callback-request — "Didn't connect? Call me back" (instant)
//   POST     /api/leads/capture          — number given before a Call / WhatsApp tap
// The guest's name/email/phone come from the session cookie + users table,
// never from the request body, so an alert can't be forged to name someone.
import { createHash } from "node:crypto";
import { parseGuestPhone } from "@/lib/guest-phone";
import { saveLead } from "@/lib/leads.server";
import { getUserPhone, setUserPhone } from "@/lib/password-auth.server";
import { getWebDb } from "@/lib/pms-db.server";
import { getSessionFromRequest } from "@/lib/session-cookie.server";
import { callTapAlert, leadAlert, notifyLeads, propertyLabel } from "@/lib/whatsapp/ops-alerts.server";

type Sql = NonNullable<ReturnType<typeof getWebDb>>;

const json = (body: object, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
const str = (v: unknown, max = 500) => (typeof v === "string" ? v.trim().slice(0, max) : "");

async function readBody(req: Request): Promise<Record<string, unknown>> {
  try {
    const b = (await req.json()) as unknown;
    return b && typeof b === "object" ? (b as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** Signed-in guest (from the session cookie) with their saved phone. */
async function currentGuest(req: Request): Promise<{ name: string | null; email: string; phone: string | null } | null> {
  const session = await getSessionFromRequest(req).catch(() => null);
  const email = session?.email?.trim().toLowerCase();
  if (!email) return null;
  const phone = await getUserPhone(email).catch(() => null);
  return { name: session?.name ?? null, email, phone };
}

/** Only the path of a URL the browser reports, never query strings (which can carry tokens). */
function pagePath(raw: unknown): string {
  const s = str(raw, 300);
  try {
    return s ? new URL(s, "https://theplixgoa.com").pathname.slice(0, 200) : "/";
  } catch {
    return "/";
  }
}

const ipHash = (req: Request) =>
  createHash("sha256")
    .update(req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown")
    .digest("hex")
    .slice(0, 16);

let tapsReady: Promise<void> | null = null;
function ensureCallTaps(sql: Sql): Promise<void> {
  if (!tapsReady) {
    tapsReady = sql`
      CREATE TABLE IF NOT EXISTS public.call_taps (
        id bigserial PRIMARY KEY,
        created_at timestamptz NOT NULL DEFAULT now(),
        kind text NOT NULL,
        page text,
        cta_location text,
        property_slug text,
        device_type text,
        guest_email text,
        guest_name text,
        guest_phone text,
        ip_hash text
      )`
      .then(() => undefined)
      .catch((err) => {
        tapsReady = null;
        throw err;
      });
  }
  return tapsReady;
}

/**
 * Logs the event; returns false when this visitor has already sent several
 * in the last 10 minutes, so a script (or an impatient double-tapper) can't
 * flood the WhatsApp groups. The row is still saved either way.
 */
async function logAndCheck(sql: Sql, row: { kind: string; page: string; cta: string; slug: string | null; device: string; email: string | null; name: string | null; phone: string | null; ip: string }, limit: number): Promise<boolean> {
  await ensureCallTaps(sql);
  const [recent] = await sql<{ n: number }[]>`
    SELECT count(*)::int AS n FROM public.call_taps WHERE ip_hash = ${row.ip} AND kind = ${row.kind} AND created_at > now() - interval '10 minutes'`;
  await sql`
    INSERT INTO public.call_taps (kind, page, cta_location, property_slug, device_type, guest_email, guest_name, guest_phone, ip_hash)
    VALUES (${row.kind}, ${row.page}, ${row.cta}, ${row.slug}, ${row.device}, ${row.email}, ${row.name}, ${row.phone}, ${row.ip})`;
  return (recent?.n ?? 0) < limit;
}

const device = (req: Request) => (/Mobile|Android|iPhone|iPad|iPod/i.test(req.headers.get("user-agent") ?? "") ? "mobile" : "desktop");

export async function handleAccountPhone(req: Request): Promise<Response> {
  const guest = await currentGuest(req);
  if (!guest) return json({ error: "Not signed in" }, 401);
  if (req.method === "GET") return json({ phone: guest.phone });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const phone = parseGuestPhone((await readBody(req))["phone"]);
  if (!phone) return json({ error: "Please enter a valid mobile number." }, 400);
  let account: Awaited<ReturnType<typeof setUserPhone>> = null;
  try {
    account = await setUserPhone(guest.email, phone);
  } catch (err) {
    console.error("[account-phone] save failed:", err instanceof Error ? err.message : err);
    return json({ error: "Could not save your number. Please try again." }, 500);
  }
  if (!account) return json({ error: "Account not found" }, 404);

  // First phone on this account (e.g. a Google sign-up): fill it into the
  // guest's sign-up lead and tell the Leads group, with a wa.me link.
  if (!guest.phone) {
    const sql = getWebDb();
    try {
      if (sql) await sql`UPDATE public.website_leads SET phone = ${phone}, updated_at = now() WHERE type = 'signup' AND lower(email) = ${guest.email} AND phone IS NULL`;
    } catch (err) {
      console.error("[account-phone] could not update the sign-up lead:", err instanceof Error ? err.message : err);
    }
    try {
      await notifyLeads(leadAlert({ type: "signup", name: account.name || account.email, email: account.email, phone, details: { phoneAdded: true } }));
    } catch (err) {
      console.error("[account-phone] alert failed:", err instanceof Error ? err.message : err);
    }
  }
  return json({ success: true, phone });
}

export async function handleCallTap(req: Request): Promise<Response> {
  if (req.method !== "POST") return new Response(null, { status: 204 });
  const body = await readBody(req);
  const outcome = str(body["outcome"], 40);
  if (outcome !== "dialer_opened" && outcome !== "dialer_not_opened") return new Response(null, { status: 204 });
  const sql = getWebDb();
  if (!sql) return new Response(null, { status: 204 });
  try {
    const guest = await currentGuest(req);
    const row = {
      kind: outcome,
      page: pagePath(body["page"]),
      cta: str(body["cta_location"], 80) || "unknown",
      slug: str(body["property_slug"], 100) || null,
      device: device(req),
      email: guest?.email ?? null,
      name: guest?.name ?? null,
      phone: guest?.phone ?? null,
      ip: ipHash(req),
    };
    if (await logAndCheck(sql, row, 4)) {
      // Leads group: a concierge call tap is a lead.
      await notifyLeads(
        callTapAlert({ dialed: outcome === "dialer_opened", name: row.name, phone: row.phone, email: row.email, page: row.page, ctaLocation: row.cta, propertySlug: row.slug, deviceType: row.device }),
      );
    }
  } catch (err) {
    console.error("[call-tap] failed:", err instanceof Error ? err.message : err);
  }
  // Always 204: the caller is a beacon that has already moved on.
  return new Response(null, { status: 204 });
}

export async function handleInstantCallback(req: Request): Promise<Response> {
  if (req.method !== "POST") return json({ success: false, reason: "Method not allowed" }, 405);
  const body = await readBody(req);
  const guest = await currentGuest(req);
  const phone = parseGuestPhone(body["phone"]) ?? guest?.phone ?? null;
  if (!phone) return json({ success: false, reason: "Please enter a valid mobile number." }, 400);
  const name = guest?.name || str(body["name"], 120) || "Website visitor";
  const page = pagePath(body["page"]);

  const sql = getWebDb();
  if (sql) {
    const allowed = await logAndCheck(
      sql,
      { kind: "instant_callback", page, cta: str(body["cta_location"], 80) || "call_fallback", slug: str(body["property_slug"], 100) || null, device: device(req), email: guest?.email ?? null, name, phone, ip: ipHash(req) },
      3,
    ).catch(() => true);
    if (!allowed) return json({ success: true, duplicate: true });
  }
  // A signed-in guest with no phone yet keeps the one they just typed.
  if (guest && !guest.phone) await setUserPhone(guest.email, phone).catch(() => null);

  const leadId = await saveLead({
    type: "callback",
    name,
    phone,
    email: guest?.email ?? null,
    message: "Tapped Call, then asked for an instant callback.",
    details: { instant: true, page, outcome: str(body["outcome"], 40) || null, ctaLocation: str(body["cta_location"], 80) || null },
    sourcePage: page,
  });
  return leadId ? json({ success: true }) : json({ success: false, reason: "Please call or WhatsApp us instead." }, 500);
}

const isoDate = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);

/**
 * The lead-capture modal (lead-capture-gate.tsx): every Call / WhatsApp tap
 * on the public site asks for the visitor's number first. Saved as a
 * "callback" lead and alerted to the Leads group straight away, so the team
 * can call back within 5 minutes even if the call never connects. The row in
 * call_taps (kind lead_capture, with the phone) lets the Heyo call-events
 * webhook tie the incoming call to this visitor.
 */
export async function handleLeadCapture(req: Request): Promise<Response> {
  if (req.method !== "POST") return json({ success: false, reason: "Method not allowed" }, 405);
  const body = await readBody(req);
  const phone = parseGuestPhone(body["phone"]);
  if (!phone) return json({ success: false, reason: "Please enter a valid mobile number." }, 400);
  const channel = body["channel"] === "whatsapp" ? "whatsapp" : "call";
  const guest = await currentGuest(req);
  const name = str(body["name"], 120) || guest?.name || "Website visitor";
  const page = pagePath(body["pageUrl"]);
  const slug = /^[a-z0-9-]{1,100}$/.test(str(body["propertySlug"], 100)) ? str(body["propertySlug"], 100) : null;
  const checkIn = isoDate(body["checkIn"]);
  const checkOut = isoDate(body["checkOut"]);
  const guestsRaw = Number(body["guests"]);
  const guests = Number.isInteger(guestsRaw) && guestsRaw > 0 && guestsRaw <= 100 ? guestsRaw : null;
  const utmSource = str(body["utmSource"], 80) || null;
  const ctaLocation = str(body["ctaLocation"], 80) || null;
  const intent = str(body["intent"], 40) || null;

  // Same visitor tapping again within 10 minutes: let them through, but don't
  // save or alert again (the team already has the number).
  const sql = getWebDb();
  if (sql) {
    const allowed = await logAndCheck(
      sql,
      { kind: "lead_capture", page, cta: ctaLocation || channel, slug, device: device(req), email: guest?.email ?? null, name, phone, ip: ipHash(req) },
      3,
    ).catch(() => true);
    if (!allowed) return json({ success: true, duplicate: true });
  }
  if (guest && !guest.phone) await setUserPhone(guest.email, phone).catch(() => null);

  const stay = [slug ? propertyLabel(slug) : null, checkIn && checkOut ? `${checkIn} → ${checkOut}` : null, guests ? `${guests} guests` : null].filter(Boolean).join(", ");
  const leadId = await saveLead({
    type: "callback",
    name,
    phone,
    email: guest?.email ?? null,
    property: stay || null,
    message: `Tapped ${channel === "call" ? "Call" : "WhatsApp"}; told to expect a callback within 5 minutes if it doesn't connect.`,
    details: { capture: true, channel, page, propertySlug: slug, checkIn, checkOut, guests, utmSource, ctaLocation, intent, device: device(req) },
    sourcePage: page,
  });
  return leadId ? json({ success: true }) : json({ success: false, reason: "Could not save your number." }, 500);
}
