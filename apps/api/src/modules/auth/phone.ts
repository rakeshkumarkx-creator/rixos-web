/**
 * Canonicalizes a mobile number for storage and login lookup:
 * strips formatting, drops a +91 country prefix (12-digit) or a leading
 * trunk 0 (11-digit), and validates the remaining digits. Returns null
 * when the input cannot be a mobile number.
 */
export function normalizePhone(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let digits = raw.replace(/\D/g, '');
  if (!digits) return null;
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  if (digits.length < 10 || digits.length > 15) return null;
  if (digits.length === 10 && !/^[6-9]/.test(digits)) return null;
  return digits;
}
