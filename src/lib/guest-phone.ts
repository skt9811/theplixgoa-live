// Guest phone numbers come in as whatever the booking form or the website
// checkout stored: "9876543210", "+91 98765 43210", "0091-98765...". These
// helpers normalise them for display, tel: links and wa.me links. A bare
// 10-digit number is treated as Indian, matching the rest of the app.
export function guestPhoneDigits(raw: string | null | undefined): string | null {
  const digits = (raw ?? "").replace(/\D/g, "");
  if (!digits) return null;
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 12 && digits.startsWith("91")) return digits;
  return digits.length >= 8 ? digits : null;
}

export function formatGuestPhone(raw: string | null | undefined): string | null {
  const full = guestPhoneDigits(raw);
  if (!full) return null;
  if (full.startsWith("91") && full.length === 12) {
    return `+91 ${full.slice(2, 7)} ${full.slice(7)}`;
  }
  return `+${full}`;
}

/** Country codes offered next to a guest phone field (+91 first, the default). */
export const PHONE_COUNTRY_CODES = [
  { code: "91", label: "🇮🇳 +91" },
  { code: "971", label: "🇦🇪 +971" },
  { code: "1", label: "🇺🇸 +1" },
  { code: "44", label: "🇬🇧 +44" },
  { code: "61", label: "🇦🇺 +61" },
  { code: "65", label: "🇸🇬 +65" },
  { code: "49", label: "🇩🇪 +49" },
  { code: "7", label: "🇷🇺 +7" },
  { code: "966", label: "🇸🇦 +966" },
  { code: "974", label: "🇶🇦 +974" },
] as const;

/**
 * Validates a guest mobile number entered as country code + local number and
 * returns it as "+<digits>". Indian numbers must be 10 digits starting 6–9
 * (a leading 0 is dropped); other countries take 6–14 digits.
 */
export function validateGuestPhone(countryCode: string, local: string): { ok: true; phone: string } | { ok: false; error: string } {
  const cc = countryCode.replace(/\D/g, "") || "91";
  let digits = local.replace(/\D/g, "");
  if (cc === "91") {
    if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
    if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
    if (!/^[6-9]\d{9}$/.test(digits)) return { ok: false, error: "Enter a valid 10-digit Indian mobile number." };
  } else if (digits.length < 6 || digits.length > 14) {
    return { ok: false, error: "Enter a valid mobile number." };
  }
  return { ok: true, phone: `+${cc}${digits}` };
}

/** Accepts "+91 98765 43210" / "919876543210" / "9876543210" as one string. */
export function parseGuestPhone(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const t = raw.trim();
  if (!t) return null;
  const digits = t.replace(/\D/g, "");
  const r = t.startsWith("+")
    ? (() => {
        const cc = PHONE_COUNTRY_CODES.map((c) => c.code)
          .sort((a, b) => b.length - a.length)
          .find((c) => digits.startsWith(c));
        return cc ? validateGuestPhone(cc, digits.slice(cc.length)) : validateGuestPhone("91", digits);
      })()
    : validateGuestPhone("91", digits);
  return r.ok ? r.phone : null;
}

/** wa.me link for a stored guest phone, or null. */
export function waMeLink(raw: string | null | undefined): string | null {
  const d = guestPhoneDigits(raw);
  return d ? `https://wa.me/${d}` : null;
}

/** "+91" for "+919876543210" (longest known code first; "+91" if unknown). */
export function phoneCountryCode(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  const cc = PHONE_COUNTRY_CODES.map((c) => c.code)
    .sort((a, b) => b.length - a.length)
    .find((c) => digits.startsWith(c));
  return `+${cc ?? "91"}`;
}
