// Remembers the /pms page a signed-out visitor was sent away from (e.g. a
// WhatsApp alert link to /pms/inquiries?id=…), so after signing in — or when
// handing off to the Android app — they land on that exact page instead of
// the dashboard. Session-scoped and short-lived.
const KEY = "plix_pms_return_to";
const MAX_AGE_MS = 30 * 60 * 1000;

const isPmsTarget = (path: string) => path.startsWith("/pms") && !path.startsWith("/pms/login") && !path.startsWith("/pms/auth");

export function rememberPmsReturnTo(): void {
  if (typeof window === "undefined") return;
  const path = window.location.pathname + window.location.search;
  if (!isPmsTarget(window.location.pathname)) return;
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ path, at: Date.now() }));
  } catch {
    // storage blocked: they land on the dashboard as before
  }
}

/** The remembered page (without clearing it), if still fresh. */
export function peekPmsReturnTo(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const { path, at } = JSON.parse(raw) as { path?: string; at?: number };
    if (!path || !at || Date.now() - at > MAX_AGE_MS || !isPmsTarget(path.split("?")[0] ?? "")) return null;
    return path;
  } catch {
    return null;
  }
}

export function consumePmsReturnTo(): string | null {
  const path = peekPmsReturnTo();
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // ignore
  }
  return path;
}
