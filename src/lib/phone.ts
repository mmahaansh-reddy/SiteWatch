/**
 * Phone numbers for WhatsApp invites. Stored in E.164 form (+919876543210).
 * A bare 10-digit Indian mobile gets +91; anything else needs its country code.
 */
export function normalizePhone(raw: string, defaultCountry = "91"): { ok: true; value: string | null } | { ok: false; error: string } {
  const s = raw.trim();
  if (!s) return { ok: true, value: null };
  let digits = s.replace(/[\s\-().]/g, "");
  if (digits.startsWith("00")) digits = `+${digits.slice(2)}`;
  if (/^0?[6-9]\d{9}$/.test(digits)) digits = `+${defaultCountry}${digits.replace(/^0/, "")}`;
  else if (/^91[6-9]\d{9}$/.test(digits)) digits = `+${digits}`;
  if (!/^\+[1-9]\d{7,14}$/.test(digits)) {
    return { ok: false, error: "Enter a mobile number, e.g. 98765 43210 or +971 50 123 4567." };
  }
  return { ok: true, value: digits };
}

/** "+919876543210" → "+91 98765 43210" (Indian numbers); others shown as stored. */
export function formatPhone(e164: string | null | undefined): string {
  if (!e164) return "";
  const m = e164.match(/^\+91(\d{5})(\d{5})$/);
  return m ? `+91 ${m[1]} ${m[2]}` : e164;
}

/** WhatsApp click-to-chat link; opens a chat with the number and a pre-filled message. */
export function whatsappUrl(e164: string | null | undefined, text: string): string {
  const to = e164 ? e164.replace(/^\+/, "") : "";
  return `https://wa.me/${to}?text=${encodeURIComponent(text)}`;
}
