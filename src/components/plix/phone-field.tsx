import { PHONE_COUNTRY_CODES } from "@/lib/guest-phone";

/** Country code (+91 default) + mobile number, used by signup and phone prompts. */
export function PhoneField({
  countryCode,
  number,
  onCountryCode,
  onNumber,
  autoFocus,
  inputMode = "numeric",
  className = "",
  inputClassName = "",
}: {
  countryCode: string;
  number: string;
  onCountryCode: (v: string) => void;
  onNumber: (v: string) => void;
  autoFocus?: boolean;
  inputMode?: "numeric" | "tel";
  className?: string;
  inputClassName?: string;
}) {
  return (
    <div className={`flex gap-2 ${className}`}>
      <select
        aria-label="Country code"
        value={countryCode}
        onChange={(e) => onCountryCode(e.target.value)}
        className={`w-[6.5rem] shrink-0 ${inputClassName}`}
      >
        {PHONE_COUNTRY_CODES.map((c) => (
          <option key={c.code} value={c.code}>
            {c.label}
          </option>
        ))}
      </select>
      <input
        required
        type="tel"
        inputMode={inputMode}
        autoComplete="tel-national"
        autoFocus={autoFocus}
        value={number}
        onChange={(e) => onNumber(e.target.value.replace(/[^\d\s-]/g, "").slice(0, 16))}
        placeholder={countryCode === "91" ? "98765 43210" : "Mobile number"}
        className={`min-w-0 flex-1 ${inputClassName}`}
      />
    </div>
  );
}
