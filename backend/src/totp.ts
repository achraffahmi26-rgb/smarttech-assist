/**
 * TOTP two-factor authentication (RFC 4226 HOTP / RFC 6238 TOTP),
 * implemented with node:crypto only — no extra dependency.
 * SHA-1, 30-second period, 6 digits (authenticator-app defaults).
 * Secrets are base32 (RFC 4648, no padding) and must never be logged.
 */
import crypto from "crypto";

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Encode(buffer: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  return output;
}

export function base32Decode(secret: string): Buffer {
  const clean = secret.toUpperCase().replace(/[\s=-]/g, "");
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of clean) {
    const index = BASE32_ALPHABET.indexOf(char);
    if (index === -1) throw new Error("Secret base32 invalide.");
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

/** 160-bit secret, the RFC 4226 recommended length. */
export function generateTotpSecret(): string {
  return base32Encode(crypto.randomBytes(20));
}

export function hotpCode(secret: string, counter: number, digits = 6): string {
  const counterBuffer = Buffer.alloc(8);
  counterBuffer.writeBigUInt64BE(BigInt(counter));
  const digest = crypto
    .createHmac("sha1", base32Decode(secret))
    .update(counterBuffer)
    .digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff);
  return String(binary % 10 ** digits).padStart(digits, "0");
}

export function totpCode(
  secret: string,
  atMs: number = Date.now(),
  digits = 6,
  periodSeconds = 30,
): string {
  return hotpCode(secret, Math.floor(atMs / 1000 / periodSeconds), digits);
}

/** Accept the current step plus/minus `window` steps (clock drift). */
export function verifyTotp(
  secret: string,
  code: string,
  atMs: number = Date.now(),
  window = 1,
): boolean {
  const candidate = String(code).replace(/\s/g, "");
  if (!/^\d{6}$/.test(candidate)) return false;
  const counter = Math.floor(atMs / 1000 / 30);
  for (let offset = -window; offset <= window; offset++) {
    const expected = hotpCode(secret, counter + offset);
    if (
      crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(candidate))
    ) {
      return true;
    }
  }
  return false;
}

export function otpauthUri(secret: string, account: string, issuer = "SmartTech Assist"): string {
  const label = encodeURIComponent(`${issuer}:${account}`);
  const params = new URLSearchParams({
    secret,
    issuer,
    algorithm: "SHA1",
    digits: "6",
    period: "30",
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}
