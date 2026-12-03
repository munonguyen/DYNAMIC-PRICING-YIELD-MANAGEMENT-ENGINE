const MD5_SHIFTS = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
  5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
  4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
  6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
] as const;

const MD5_CONSTANTS = Array.from(
  { length: 64 },
  (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0
);

function utf8Bytes(str: string): number[] {
  const encoded = unescape(encodeURIComponent(str));
  const out: number[] = [];
  for (let i = 0; i < encoded.length; i += 1) {
    out.push(encoded.charCodeAt(i) & 0xff);
  }
  return out;
}

/** Pure-JS MD5 hex digest matching PostgreSQL MD5(user_id::text) across Hermes iOS/Android. */
export function md5Hex(input: string): string {
  const bytes = utf8Bytes(input);
  const words: number[] = [];
  for (let i = 0; i < bytes.length; i += 1) {
    words[i >> 2] = (words[i >> 2] ?? 0) | ((bytes[i] & 0xff) << ((i % 4) * 8));
  }
  const bitLen = bytes.length * 8;
  words[bitLen >> 5] = (words[bitLen >> 5] ?? 0) | (0x80 << (bitLen % 32));
  const paddedLen = (((bitLen + 64) >>> 9) << 4) + 16;
  while (words.length < paddedLen) words.push(0);
  words[paddedLen - 2] = bitLen >>> 0;

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  for (let i = 0; i < words.length; i += 16) {
    let a = a0;
    let b = b0;
    let c = c0;
    let d = d0;
    for (let j = 0; j < 64; j += 1) {
      let f: number;
      let g: number;
      if (j < 16) {
        f = (b & c) | (~b & d);
        g = j;
      } else if (j < 32) {
        f = (d & b) | (~d & c);
        g = (5 * j + 1) % 16;
      } else if (j < 48) {
        f = b ^ c ^ d;
        g = (3 * j + 5) % 16;
      } else {
        f = c ^ (b | ~d);
        g = (7 * j) % 16;
      }
      const temp = d >>> 0;
      d = c;
      c = b;
      const sum = (a + f + MD5_CONSTANTS[j] + (words[i + g] | 0)) >>> 0;
      const shift = MD5_SHIFTS[j];
      const rot = ((sum << shift) | (sum >>> (32 - shift))) >>> 0;
      b = (b + rot) >>> 0;
      a = temp;
    }
    a0 = (a0 + a) >>> 0;
    b0 = (b0 + b) >>> 0;
    c0 = (c0 + c) >>> 0;
    d0 = (d0 + d) >>> 0;
  }

  return [a0, b0, c0, d0]
    .map((word) =>
      [0, 8, 16, 24].map((sh) => ((word >>> sh) & 0xff).toString(16).padStart(2, '0')).join('')
    )
    .join('');
}

/** Matches backend `LEFT(username, 2) || '•••-' || RIGHT(MD5(user_id::text), 6)` handle format. */
export function computeMaskedPlayerHandle(userId?: string | null, username?: string | null): string | null {
  const cleanId = userId?.trim().toLowerCase();
  const cleanUser = username?.trim();
  if (!cleanId || !cleanUser) return null;
  const prefix = Array.from(cleanUser).slice(0, 2).join('');
  const suffix = md5Hex(cleanId).slice(-6);
  return `${prefix}•••-${suffix}`;
}

/** Extracts 2 crisp initials from either masked handles or full names. */
export function getRankingInitials(name: string): string {
  const clean = name.trim();
  if (!clean) return 'AP';
  if (clean.includes('•••-')) {
    const letters = clean.split('•••-')[0]?.replace(/[^a-zA-Z0-9]/g, '') ?? '';
    return (letters.slice(0, 2) || 'AP').toUpperCase();
  }
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0] ?? ''}${words[1][0] ?? ''}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

export interface AvatarTone {
  bg: string;
  text: string;
  ring: string;
}

const AVATAR_TONES: readonly AvatarTone[] = [
  { bg: '#E7F7D4', text: '#16422C', ring: '#BFE49B' },
  { bg: '#E0F2FE', text: '#0C4A6E', ring: '#BAE6FD' },
  { bg: '#FEF3C7', text: '#92400E', ring: '#FDE68A' },
  { bg: '#EDE9FE', text: '#4C1D95', ring: '#DDD6FE' },
  { bg: '#FCE7F3', text: '#831843', ring: '#FBCFE8' },
  { bg: '#DCFCE7', text: '#14532D', ring: '#BBF7D0' },
] as const;

export function getRankingAvatarTone(seed: string): AvatarTone {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_TONES[hash % AVATAR_TONES.length];
}

