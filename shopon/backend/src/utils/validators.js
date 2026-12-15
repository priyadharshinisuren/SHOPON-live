/**
 * India phone validation:
 * Accepts +91XXXXXXXXXX, 91XXXXXXXXXX, 0XXXXXXXXXX, or XXXXXXXXXX
 * where the 10-digit subscriber number starts with 6, 7, 8, or 9.
 */
export function normalizeIndiaPhone(input) {
  if (!input || typeof input !== 'string') return null;
  const digits = input.replace(/[\s\-()]/g, '');
  const match = digits.match(/^(?:\+91|91|0)?([6-9]\d{9})$/);
  if (!match) return null;
  return `+91 ${match[1]}`;
}

export function isValidIndiaPhone(input) {
  return normalizeIndiaPhone(input) !== null;
}

/**
 * India PIN code validation:
 * Exactly 6 digits, first digit 1-9 (cannot start with 0).
 */
export function normalizeIndiaPin(input) {
  if (!input || typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (!/^[1-9][0-9]{5}$/.test(trimmed)) return null;
  return trimmed;
}

export function isValidIndiaPin(input) {
  return normalizeIndiaPin(input) !== null;
}

export function generateOrderNumber() {
  const ts = Date.now().toString(36).toUpperCase();
  const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `SHP-${ts}-${rand}`;
}
