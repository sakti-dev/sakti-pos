// biome-ignore-all lint/suspicious/noBitwiseOperators: base64url bit-packing is the codec's core math
const BASE64URL =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

const BASE64_PAD = /[=]+$/u;
const BASE64URL_FORBIDDEN = /[+/]/u;
const BASE64URL_ALPHABET = /[^A-Za-z0-9\-_=]/u;

/** Base64url (RFC 4648 §5) without padding — safe in URLs and QR codes. */
export const bytesToBase64Url = (bytes: Uint8Array): string => {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = bytes[i + 1];
    const b2 = bytes[i + 2];
    out += BASE64URL[b0 >> 2];
    if (b1 === undefined) {
      out += BASE64URL[(b0 & 0b11) << 4];
      break;
    }
    out += BASE64URL[((b0 & 0b11) << 4) | (b1 >> 4)];
    if (b2 === undefined) {
      out += BASE64URL[(b1 & 0b1111) << 2];
      break;
    }
    out += BASE64URL[((b1 & 0b1111) << 2) | (b2 >> 6)];
    out += BASE64URL[b2 & 0b11_1111];
  }
  return out;
};

const REVERSE = new Map<string, number>(
  [...BASE64URL].map((char, index) => [char, index])
);

/** Throws on any character outside the base64url alphabet (including padding). */
export const base64UrlToBytes = (input: string): Uint8Array => {
  if (input.length === 0) {
    return new Uint8Array();
  }
  const clean = input.replace(BASE64_PAD, "");
  if (BASE64URL_FORBIDDEN.test(clean) || BASE64URL_ALPHABET.test(input)) {
    throw new Error("invalid base64url character");
  }
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let outIndex = 0;
  let buffer = 0;
  let bits = 0;
  for (const char of clean) {
    const value = REVERSE.get(char);
    if (value === undefined) {
      throw new Error("invalid base64url character");
    }
    buffer = (buffer << 6) | value;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[outIndex++] = (buffer >> bits) & 0xff;
    }
  }
  return out;
};

export const bytesToHex = (bytes: Uint8Array): string =>
  [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
