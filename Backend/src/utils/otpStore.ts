import crypto from 'node:crypto';

interface OtpEntry {
  hash: string;
  expiresAt: number;
  attempts: number;
}

const store = new Map<string, OtpEntry>();
const OTP_TTL_MS = 5 * 60 * 1000;
const MAX_ATTEMPTS = 5;

function hashOtp(key: string, otp: string): string {
  return crypto.createHash('sha256').update(`${key}:${otp}`).digest('hex');
}

export function issueOtp(scope: 'customer' | 'rider', phone: string): string {
  const key = `${scope}:${phone}`;
  const otp = String(crypto.randomInt(1000, 10000));
  store.set(key, {
    hash: hashOtp(key, otp),
    expiresAt: Date.now() + OTP_TTL_MS,
    attempts: 0,
  });
  return otp;
}

export function verifyOtp(scope: 'customer' | 'rider', phone: string, otp: string): { ok: boolean; reason?: string } {
  const key = `${scope}:${phone}`;
  const entry = store.get(key);
  if (!entry) {
    return { ok: false, reason: 'OTP expired or not requested. Please request a new OTP.' };
  }
  if (Date.now() > entry.expiresAt) {
    store.delete(key);
    return { ok: false, reason: 'OTP has expired. Please request a new OTP.' };
  }
  entry.attempts += 1;
  if (entry.attempts > MAX_ATTEMPTS) {
    store.delete(key);
    return { ok: false, reason: 'Too many invalid attempts. Please request a new OTP.' };
  }
  const expectedBuf = Buffer.from(entry.hash, 'hex');
  const actualBuf = Buffer.from(hashOtp(key, otp.trim()), 'hex');
  if (expectedBuf.length !== actualBuf.length || !crypto.timingSafeEqual(expectedBuf, actualBuf)) {
    return { ok: false, reason: 'Invalid OTP. Please try again.' };
  }
  store.delete(key);
  return { ok: true };
}
