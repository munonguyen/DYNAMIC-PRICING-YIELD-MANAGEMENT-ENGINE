/** Native password login uses a browser challenge; the one-time proof stays in memory. */
export interface NativeTurnstileStart {
  challengeId: string;
  proof: string;
  challengeUrl: string;
  expiresInSeconds: number;
}

export interface NativeTurnstileStatus {
  verified: boolean;
  expiresInSeconds: number;
}

export interface NativeTurnstileProof {
  turnstileChallengeId: string;
  turnstileProof: string;
}

export interface NativeTurnstileDependencies {
  start: () => Promise<NativeTurnstileStart>;
  status: (challengeId: string, proof: string, timeoutMs: number) => Promise<NativeTurnstileStatus>;
  openUrl: (url: string) => Promise<unknown>;
  apiBaseUrl: string;
  language: 'vi' | 'en';
  now?: () => number;
  sleep?: (milliseconds: number) => Promise<void>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PROOF = /^[A-Za-z0-9_-]{32,128}$/;
const MAX_WAIT_MS = 300_000;
const MAX_TICKET_LENGTH = 2048;
const MAX_CHALLENGE_URL_LENGTH = 4096;
const TRUSTED_ORIGINS = new Set(['https://arenapulse.online', 'https://www.arenapulse.online']);
const COPY = {
  vi: {
    unavailable: 'Chưa thể xác minh bảo mật. Vui lòng thử đăng nhập lại.',
    timeout: 'Phiên xác minh bảo mật đã hết hạn. Vui lòng đăng nhập lại để nhận phiên mới.',
    browser: 'Không mở được trang xác minh. Vui lòng kiểm tra trình duyệt và thử lại.',
  },
  en: {
    unavailable: 'Security verification is unavailable. Please try signing in again.',
    timeout: 'Security verification expired. Please sign in again to start a new challenge.',
    browser: 'The verification page could not open. Please check your browser and try again.',
  },
} as const;

function validChallengeUrl(started: NativeTurnstileStart, apiBaseUrl: string): boolean {
  try {
    if (typeof started.challengeUrl !== 'string' || started.challengeUrl.length > MAX_CHALLENGE_URL_LENGTH) return false;
    const expectedOrigin = new URL(apiBaseUrl).origin;
    const target = new URL(started.challengeUrl);
    const fragment = /^#challenge=([0-9a-f-]{36})&ticket=([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i.exec(target.hash);
    return TRUSTED_ORIGINS.has(expectedOrigin)
      && target.origin === expectedOrigin
      && !target.username && !target.password
      && target.pathname === '/auth/turnstile.html'
      && target.search === ''
      && fragment !== null
      && fragment[1] === started.challengeId
      && fragment[2].length <= MAX_TICKET_LENGTH;
  } catch {
    return false;
  }
}

function isTransient(error: unknown): boolean {
  if (!error || typeof error !== 'object' || !('status' in error)) return false;
  const status = (error as { status?: unknown }).status;
  return typeof status === 'number' && (status === 0 || status === 408 || status === 429 || status >= 500);
}

export async function completeNativeTurnstileChallenge(
  deps: NativeTurnstileDependencies
): Promise<NativeTurnstileProof> {
  const text = COPY[deps.language];
  const now = deps.now ?? Date.now;
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const beganAt = now();
  const started = await deps.start();
  if (!started || typeof started.challengeId !== 'string' || !UUID.test(started.challengeId)
    || typeof started.proof !== 'string' || !PROOF.test(started.proof)
    || !Number.isFinite(started.expiresInSeconds) || started.expiresInSeconds <= 0
    || !validChallengeUrl(started, deps.apiBaseUrl)) {
    throw new Error(text.unavailable);
  }
  const deadline = Math.min(beganAt + MAX_WAIT_MS, now() + Math.min(300, started.expiresInSeconds) * 1000);
  if (now() >= deadline) throw new Error(text.timeout);
  try {
    await deps.openUrl(started.challengeUrl);
  } catch {
    throw new Error(text.browser);
  }
  let delay = 1000;
  let consecutiveErrors = 0;
  while (now() < deadline) {
    let status: NativeTurnstileStatus;
    try {
      status = await deps.status(started.challengeId, started.proof, Math.max(1, Math.min(12_000, deadline - now())));
      consecutiveErrors = 0;
    } catch (error) {
      if (now() >= deadline) throw new Error(text.timeout);
      if (!isTransient(error) || ++consecutiveErrors >= 3) throw new Error(text.unavailable);
      await sleep(Math.min(delay, Math.max(0, deadline - now())));
      delay = Math.min(3000, delay + 500);
      continue;
    }
    if (now() >= deadline) throw new Error(text.timeout);
    if (!status || typeof status.verified !== 'boolean' || !Number.isFinite(status.expiresInSeconds)) {
      throw new Error(text.unavailable);
    }
    if (status.expiresInSeconds <= 0) throw new Error(text.timeout);
    if (status.verified) {
      return { turnstileChallengeId: started.challengeId, turnstileProof: started.proof };
    }
    await sleep(Math.min(delay, Math.max(0, deadline - now()), status.expiresInSeconds * 1000));
    delay = Math.min(3000, delay + 500);
  }
  throw new Error(text.timeout);
}
