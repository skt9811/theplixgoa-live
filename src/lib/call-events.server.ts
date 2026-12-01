// Server-only. POST /api/webhooks/call-events (wired in src/server.ts) —
// incoming / answered / missed / completed events from the Heyo routing line
// behind the concierge number (+91-9009800809).
//
// Auth: header `x-webhook-secret` must equal CALL_EVENTS_WEBHOOK_SECRET (or,
// if that isn't set, the existing AIRBNB_WEBHOOK_SECRET).
// Heyo's exact payload isn't fixed here, so common field names are accepted
// (event|status|call_status|type, caller|from|caller_number|customer_number,
// call_id|callId|id, duration|duration_seconds, called|to|did). Every raw
// payload is saved in call_events for checking.
//
// Each event is reconciled against the website's own call_taps
// (guest-leads.server.ts): same phone as a signed-in guest's tap or an
// instant-callback request, else the most recent anonymous website tap in
// the 3 minutes before the call, and against known leads / guest accounts.
// "🚨 Missed Call" and "✅ Call Connected" go to the WhatsApp Leads group,
// once per call and outcome; ringing/unknown events are stored only.
import { timingSafeEqual } from "node:crypto";
import { formatGuestPhone, guestPhoneDigits, waMeLink } from "@/lib/guest-phone";
import { getWebDb } from "@/lib/pms-db.server";
import { notifyLeads, propertyLabel } from "@/lib/whatsapp/ops-alerts.server";

type Sql = NonNullable<ReturnType<typeof getWebDb>>;
type CallEvent = "incoming" | "answered" | "missed" | "completed" | "unknown";

const json = (body: object, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function pick(body: Record<string, unknown>, keys: string[]): string | null {
  for (const k of keys) {
    const v = body[k];
    if (typeof v === "string" && v.trim()) return v.trim().slice(0, 200);
    if (typeof v === "number" && Number.isFinite(v)) return String(v);
  }
  return null;
}

function classify(raw: string | null): CallEvent {
  const s = (raw ?? "").toLowerCase();
  if (/miss|no[-_ ]?answer|unanswered|abandon|busy|not[-_ ]?answered|voicemail/.test(s)) return "missed";
  if (/complete|ended|end$|hangup|hang_up|disconnect/.test(s)) return "completed";
  if (/answer|connect|picked/.test(s)) return "answered";
  if (/incoming|ring|initiat|start|new/.test(s)) return "incoming";
  return "unknown";
}

const secretMatches = (given: string, expected: string) => {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
};

let ready: Promise<void> | null = null;
function ensureTable(sql: Sql): Promise<void> {
  if (!ready) {
    ready = sql`
      CREATE TABLE IF NOT EXISTS public.call_events (
        id bigserial PRIMARY KEY,
        received_at timestamptz NOT NULL DEFAULT now(),
        event text NOT NULL,
        raw_status text,
        call_id text,
        caller text,
        called text,
        duration_seconds int,
        matched_tap_id bigint,
        match_kind text,
        raw jsonb NOT NULL
      )`
      .then(() => undefined)
      .catch((err) => {
        ready = null;
        throw err;
      });
  }
  return ready;
}

type Tap = { id: string; kind: string; page: string | null; cta_location: string | null; property_slug: string | null; guest_name: string | null; guest_email: string | null; created_at: Date };

/** Best website tap for this caller: same phone first, else a recent anonymous tap. */
async function matchTap(sql: Sql, callerDigits: string | null): Promise<{ tap: Tap; kind: "same_phone" | "recent_tap" } | null> {
  try {
    if (callerDigits) {
      const last10 = callerDigits.slice(-10);
      const [byPhone] = await sql<Tap[]>`
        SELECT id, kind, page, cta_location, property_slug, guest_name, guest_email, created_at FROM public.call_taps
        WHERE guest_phone IS NOT NULL AND right(regexp_replace(guest_phone, '\\D', '', 'g'), 10) = ${last10}
          AND created_at > now() - interval '24 hours'
        ORDER BY created_at DESC LIMIT 1`;
      if (byPhone) return { tap: byPhone, kind: "same_phone" };
    }
    const [recent] = await sql<Tap[]>`
      SELECT id, kind, page, cta_location, property_slug, guest_name, guest_email, created_at FROM public.call_taps
      WHERE kind = 'dialer_opened' AND created_at > now() - interval '3 minutes'
      ORDER BY created_at DESC LIMIT 1`;
    return recent ? { tap: recent, kind: "recent_tap" } : null;
  } catch {
    return null; // call_taps may not exist yet
  }
}

const ist = (d: Date) => d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

/** A known lead or guest account with this number (last 10 digits). */
async function matchKnownPerson(sql: Sql, callerDigits: string | null): Promise<{ name: string; source: string; email: string | null } | null> {
  if (!callerDigits) return null;
  const last10 = callerDigits.slice(-10);
  try {
    const [user] = await sql<{ name: string | null; email: string }[]>`
      SELECT name, email FROM users WHERE phone IS NOT NULL AND right(regexp_replace(phone, '\\D', '', 'g'), 10) = ${last10} LIMIT 1`;
    if (user) return { name: user.name || user.email, source: "guest account", email: user.email };
  } catch {
    // users.phone may not exist yet on an old database
  }
  try {
    const [lead] = await sql<{ name: string; type: string; email: string | null }[]>`
      SELECT name, type, email FROM public.website_leads WHERE phone IS NOT NULL AND right(regexp_replace(phone, '\\D', '', 'g'), 10) = ${last10}
      ORDER BY created_at DESC LIMIT 1`;
    if (lead) return { name: lead.name, source: `website lead (${lead.type})`, email: lead.email };
  } catch {
    // no leads table yet
  }
  return null;
}

/** Phone number inside free text, e.g. a Heyo notification "Missed call from +91 98765 43210". */
function phoneInText(text: string): string | null {
  const m = /(\+?\d[\d\s-]{8,16}\d)/.exec(text);
  return m ? m[1]!.replace(/[\s-]/g, "") : null;
}

export async function handleCallEventsWebhook(req: Request): Promise<Response> {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  // Its own secret if set, else the existing Airbnb webhook secret.
  const secret = (process.env["CALL_EVENTS_WEBHOOK_SECRET"] || process.env["AIRBNB_WEBHOOK_SECRET"])?.trim().replace(/^["']|["']$/g, "");
  if (!secret) return json({ error: "Webhook not configured" }, 503);
  if (!secretMatches(req.headers.get("x-webhook-secret") ?? "", secret)) return json({ error: "Unauthorized" }, 401);

  let body: Record<string, unknown> = {};
  const text = await req.text();
  try {
    const parsed = JSON.parse(text) as unknown;
    if (parsed && typeof parsed === "object") body = parsed as Record<string, unknown>;
  } catch {
    // Some telephony providers post form data.
    body = Object.fromEntries(new URLSearchParams(text));
  }

  // Two shapes: a structured CDR (caller, status, duration, agent,
  // recordingUrl) or an Android notification forwarded from the Heyo app
  // (title, text), where status and number are read from the words.
  const notifTitle = pick(body, ["title", "notification_title", "notificationTitle"]);
  const notifText = pick(body, ["text", "body", "message", "notification_text", "notificationText"]);
  const notification = [notifTitle, notifText].filter(Boolean).join(" — ");
  const rawStatus = pick(body, ["event", "status", "call_status", "callStatus", "type", "event_type", "eventType"]) ?? (notification || null);
  const event = classify(rawStatus);
  const caller =
    pick(body, ["caller", "from", "caller_number", "callerNumber", "customer_number", "customerNumber", "caller_id", "callerId", "msisdn"]) ??
    (notification ? phoneInText(notification) : null);
  const called = pick(body, ["called", "to", "did", "virtual_number", "virtualNumber", "receiver"]);
  const callId = pick(body, ["call_id", "callId", "call_sid", "callSid", "uuid", "id"]);
  const agent = pick(body, ["agent", "agent_name", "agentName", "answered_by", "answeredBy"]);
  const recordingUrl = pick(body, ["recordingUrl", "recording_url", "recording"]);
  const durationRaw = pick(body, ["duration", "duration_seconds", "durationSeconds", "talk_time", "talkTime"]);
  const duration = durationRaw && /^\d+$/.test(durationRaw) ? Number(durationRaw) : null;
  const callerDigits = guestPhoneDigits(caller);

  const sql = getWebDb();
  if (!sql) return json({ error: "Database not configured" }, 503);

  let match: Awaited<ReturnType<typeof matchTap>> = null;
  let person: Awaited<ReturnType<typeof matchKnownPerson>> = null;
  let alert = false;
  try {
    await ensureTable(sql);
    match = await matchTap(sql, callerDigits);
    person = await matchKnownPerson(sql, callerDigits);
    // One alert per call and outcome: Heyo can send ringing + answered + ended
    // for the same call, and a forwarded notification can repeat.
    const kind = event === "missed" ? "missed" : event === "answered" || event === "completed" ? "connected" : null;
    if (kind) {
      const [dupe] = await sql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM public.call_events
        WHERE (CASE WHEN event = 'missed' THEN 'missed' WHEN event IN ('answered', 'completed') THEN 'connected' END) = ${kind}
          AND ((${callId}::text IS NOT NULL AND call_id = ${callId}) OR (${callId}::text IS NULL AND caller IS NOT DISTINCT FROM ${caller} AND received_at > now() - interval '3 minutes'))`;
      alert = (dupe?.n ?? 0) === 0;
    }
    await sql`
      INSERT INTO public.call_events (event, raw_status, call_id, caller, called, duration_seconds, matched_tap_id, match_kind, raw)
      VALUES (${event}, ${rawStatus?.slice(0, 200) ?? null}, ${callId}, ${caller}, ${called}, ${duration}, ${match?.tap.id ?? null}, ${match?.kind ?? null}, ${sql.json(body as never)})`;
  } catch (err) {
    console.error("[call-events] save failed:", err instanceof Error ? err.message : err);
  }

  if (alert) {
    const lines = [event === "missed" ? "🚨 *Missed Call* — please call back" : "✅ *Call Connected*"];
    if (caller) {
      lines.push(`📱 ${formatGuestPhone(caller) ?? caller}`);
      const wa = waMeLink(caller);
      if (wa) lines.push(`💬 ${wa}`);
    } else {
      lines.push("📱 Caller number hidden");
    }
    if (person) lines.push(`👤 ${person.name} · ${person.source}`);
    if (agent && event !== "missed") lines.push(`🎧 Answered by ${agent}`);
    if (duration !== null && event !== "missed") lines.push(`⏱️ ${Math.floor(duration / 60)}m ${duration % 60}s`);
    if (match) {
      const t = match.tap;
      const who = t.guest_name || t.guest_email;
      lines.push(
        match.kind === "same_phone"
          ? `🔗 Website guest${who ? `: ${who}` : ""} — ${t.kind === "instant_callback" ? "asked for a callback" : "tapped Call"} at ${ist(t.created_at)} on ${t.page ?? "/"}`
          : `🔗 Likely from a website Call tap at ${ist(t.created_at)} on ${t.page ?? "/"}`,
      );
      if (t.property_slug) lines.push(`🏠 ${propertyLabel(t.property_slug)}`);
    }
    if (recordingUrl && /^https?:\/\//.test(recordingUrl)) lines.push(`🎙️ ${recordingUrl}`);
    lines.push(`🕐 ${ist(new Date())}`);
    try {
      await notifyLeads(lines.join("\n"));
    } catch (err) {
      console.error("[call-events] alert failed:", err instanceof Error ? err.message : err);
    }
  }
  return json({ success: true, event, matched: match?.kind ?? null, known: person?.source ?? null });
}
