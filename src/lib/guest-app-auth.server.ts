// Server-only. Google sign-in for the guest Android app (com.theplix.app).
// Google refuses OAuth inside an app WebView, so the app runs it in a Chrome
// Custom Tab (/app-signin). That tab ends up with the session cookie, not the
// app, so it hands the app a short-lived token over a deep link:
//   POST /api/auth/app-handoff/mint      (in the tab)  → { token }
//   POST /api/auth/app-handoff/complete  (in the app)  → session cookie
// The token is bound to SHA-256(verifier); the verifier never leaves the app,
// so a token caught by another app claiming the same link scheme is useless,
// and nobody can push their own sign-in into someone else's app.
import { createHash, timingSafeEqual } from "node:crypto";
import { decode, encode } from "@auth/core/jwt";
import { buildSessionCookie } from "@/lib/password-auth.server";
import { getSessionFromRequest } from "@/lib/session-cookie.server";

// Separate salt = separate key: this token can never pass as a session.
const SALT = "plix-guest-app-handoff";
const MAX_AGE_SECONDS = 120;

const json = (body: object, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers } });

export async function handleGuestAppHandoff(req: Request, action: string): Promise<Response> {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const secret = process.env["AUTH_SECRET"];
  if (!secret) return json({ error: "Sign-in isn't available right now." }, 503);
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const field = (k: string) => (typeof body?.[k] === "string" ? (body[k] as string) : "");

  if (action === "mint") {
    const challenge = field("challenge");
    if (!/^[0-9a-f]{64}$/.test(challenge)) return json({ error: "Invalid request" }, 400);
    const session = await getSessionFromRequest(req);
    if (!session?.sub || !session.email) return json({ error: "Google sign-in did not complete." }, 401);
    const token = await encode({
      token: { sub: session.sub, name: session.name ?? null, email: session.email, picture: session.picture ?? null, challenge },
      secret,
      salt: SALT,
      maxAge: MAX_AGE_SECONDS,
    });
    return json({ token });
  }

  if (action === "complete") {
    const payload = await decode({ token: field("token"), secret, salt: SALT }).catch(() => null);
    const expected = typeof payload?.["challenge"] === "string" ? payload["challenge"] : "";
    const given = createHash("sha256").update(field("verifier")).digest("hex");
    if (!payload?.sub || !payload.email || expected.length !== given.length || !timingSafeEqual(Buffer.from(expected), Buffer.from(given))) {
      return json({ error: "This sign-in link has expired. Please try again." }, 401);
    }
    const cookie = await buildSessionCookie(req, { id: payload.sub, name: payload.name ?? null, email: payload.email, image: payload.picture ?? null });
    return json({ success: true }, 200, { "Set-Cookie": cookie });
  }
  return json({ error: "Not found" }, 404);
}
