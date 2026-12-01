import crypto from 'node:crypto';
import { hashSha256, signToken } from './security.ts';

export type OtpProviderKind =
  | 'AADHAAR_AUA'
  | 'TWILIO_VERIFY'
  | 'MSG91'
  | 'FAST2SMS'
  | 'DEMO_PREVIEW'
  | 'UNCONFIGURED';
export type VerificationMethod = 'AADHAAR_OTP_AUTH' | 'MOBILE_SMS_OTP' | 'DEMO_MOBILE_OTP';

export interface OtpProviderStatus {
  configured: boolean;
  provider: OtpProviderKind;
  verificationMethod: VerificationMethod;
  label: string;
  requiredEnvVars: string[];
}

interface VolatileOtpChallenge {
  hmacDigest: string;
  expiresAt: number;
  attempts: number;
  mobile: string;
  provider: OtpProviderKind;
}

// Volatile in-memory challenge store only (OTPs are never persisted to disk, DB, or logs)
const ephemeralChallengeStore = new Map<string, VolatileOtpChallenge>();
const CHALLENGE_HMAC_SECRET = crypto.randomBytes(32);

function cleanupExpiredChallenges(): void {
  const now = Date.now();
  for (const [key, entry] of ephemeralChallengeStore.entries()) {
    if (entry.expiresAt <= now) {
      ephemeralChallengeStore.delete(key);
    }
  }
}

function digestOtp(challengeId: string, mobile: string, otp: string): string {
  return crypto
    .createHmac('sha256', CHALLENGE_HMAC_SECRET)
    .update(`${challengeId}:${mobile}:${otp}`)
    .digest('hex');
}

export function getOtpProviderStatus(): OtpProviderStatus {
  if (process.env.AADHAAR_OTP_API_URL?.trim() && process.env.AADHAAR_OTP_API_KEY?.trim()) {
    return {
      configured: true,
      provider: 'AADHAAR_AUA',
      verificationMethod: 'AADHAAR_OTP_AUTH',
      label: 'Authorized Aadhaar Authentication Gateway',
      requiredEnvVars: [],
    };
  }
  if (
    process.env.TWILIO_ACCOUNT_SID?.trim() &&
    process.env.TWILIO_AUTH_TOKEN?.trim() &&
    process.env.TWILIO_VERIFY_SERVICE_SID?.trim()
  ) {
    return {
      configured: true,
      provider: 'TWILIO_VERIFY',
      verificationMethod: 'MOBILE_SMS_OTP',
      label: 'Mobile Verification via Twilio Verify SMS OTP',
      requiredEnvVars: [],
    };
  }
  if (process.env.MSG91_AUTH_KEY?.trim() && process.env.MSG91_TEMPLATE_ID?.trim()) {
    return {
      configured: true,
      provider: 'MSG91',
      verificationMethod: 'MOBILE_SMS_OTP',
      label: 'Mobile Verification via MSG91 DLT SMS OTP',
      requiredEnvVars: [],
    };
  }
  if (process.env.FAST2SMS_API_KEY?.trim()) {
    return {
      configured: true,
      provider: 'FAST2SMS',
      verificationMethod: 'MOBILE_SMS_OTP',
      label: 'Mobile Verification via Fast2SMS OTP',
      requiredEnvVars: [],
    };
  }
  return {
    configured: false,
    provider: 'UNCONFIGURED',
    verificationMethod: 'MOBILE_SMS_OTP',
    label: 'Live OTP Gateway Not Configured',
    requiredEnvVars: [
      'TWILIO_ACCOUNT_SID + TWILIO_AUTH_TOKEN + TWILIO_VERIFY_SERVICE_SID',
      'or MSG91_AUTH_KEY + MSG91_TEMPLATE_ID',
      'or FAST2SMS_API_KEY',
      'or AADHAAR_OTP_API_URL + AADHAAR_OTP_API_KEY',
    ],
  };
}

export async function dispatchRealOtp(
  mobile: string,
  aadhaarLast4?: string,
  allowDemo = false
): Promise<{
  challengeId: string;
  provider: OtpProviderKind;
  verificationMethod: VerificationMethod;
  expiresInSeconds: number;
  demoOtp?: string;
}> {
  cleanupExpiredChallenges();
  const status = getOtpProviderStatus();
  const challengeId = crypto.randomUUID();
  const expiresInSeconds = 300;

  if (!status.configured) {
    if (!allowDemo) {
      const err = new Error(
        'Live OTP service credentials are not configured on the server. Add Twilio Verify, MSG91, Fast2SMS, or an authorized Aadhaar OTP gateway in environment secrets.'
      ) as Error & { statusCode?: number };
      err.statusCode = 503;
      throw err;
    }

    const demoOtp = String(crypto.randomInt(100000, 1000000));
    ephemeralChallengeStore.set(challengeId, {
      hmacDigest: digestOtp(challengeId, mobile, demoOtp),
      expiresAt: Date.now() + expiresInSeconds * 1000,
      attempts: 0,
      mobile,
      provider: 'DEMO_PREVIEW',
    });

    return {
      challengeId,
      provider: 'DEMO_PREVIEW',
      verificationMethod: 'DEMO_MOBILE_OTP',
      expiresInSeconds,
      demoOtp,
    };
  }

  const e164Mobile = `+91${mobile}`;

  if (status.provider === 'TWILIO_VERIFY') {
    const sid = process.env.TWILIO_ACCOUNT_SID!.trim();
    const token = process.env.TWILIO_AUTH_TOKEN!.trim();
    const serviceSid = process.env.TWILIO_VERIFY_SERVICE_SID!.trim();
    const auth = Buffer.from(`${sid}:${token}`).toString('base64');

    const body = new URLSearchParams({
      To: e164Mobile,
      Channel: 'sms',
    });

    const resp = await fetch(
      `https://verify.twilio.com/v2/Services/${encodeURIComponent(serviceSid)}/Verifications`,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: body.toString(),
      }
    );

    if (!resp.ok) {
      const detail = await resp.text();
      throw new Error(`Twilio Verify failed (${resp.status}): ${detail.slice(0, 180)}`);
    }

    ephemeralChallengeStore.set(challengeId, {
      hmacDigest: hashSha256(e164Mobile),
      expiresAt: Date.now() + expiresInSeconds * 1000,
      attempts: 0,
      mobile,
      provider: 'TWILIO_VERIFY',
    });

    return {
      challengeId,
      provider: 'TWILIO_VERIFY',
      verificationMethod: 'MOBILE_SMS_OTP',
      expiresInSeconds,
    };
  }

  if (status.provider === 'AADHAAR_AUA') {
    const apiUrl = process.env.AADHAAR_OTP_API_URL!.trim();
    const apiKey = process.env.AADHAAR_OTP_API_KEY!.trim();
    const resp = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        action: 'send_otp',
        mobile,
        aadhaarLast4,
        referenceId: challengeId,
      }),
    });
    if (!resp.ok) {
      throw new Error(`Authorized Aadhaar OTP gateway returned HTTP ${resp.status}`);
    }
    ephemeralChallengeStore.set(challengeId, {
      hmacDigest: hashSha256(mobile),
      expiresAt: Date.now() + expiresInSeconds * 1000,
      attempts: 0,
      mobile,
      provider: 'AADHAAR_AUA',
    });
    return {
      challengeId,
      provider: 'AADHAAR_AUA',
      verificationMethod: 'AADHAAR_OTP_AUTH',
      expiresInSeconds,
    };
  }

  // MSG91 or Fast2SMS: generate cryptographic 6-digit OTP, send via HTTPS gateway, keep only HMAC in RAM
  const otp = String(crypto.randomInt(100000, 1000000));

  if (status.provider === 'MSG91') {
    const authKey = process.env.MSG91_AUTH_KEY!.trim();
    const templateId = process.env.MSG91_TEMPLATE_ID!.trim();
    const resp = await fetch(
      `https://control.msg91.com/api/v5/otp?template_id=${encodeURIComponent(templateId)}&mobile=91${mobile}&otp=${otp}`,
      {
        method: 'POST',
        headers: {
          authkey: authKey,
          'Content-Type': 'application/json',
        },
      }
    );
    if (!resp.ok) {
      throw new Error(`MSG91 OTP dispatch failed with HTTP ${resp.status}`);
    }
  } else if (status.provider === 'FAST2SMS') {
    const apiKey = process.env.FAST2SMS_API_KEY!.trim();
    const resp = await fetch('https://www.fast2sms.com/dev/bulkV2', {
      method: 'POST',
      headers: {
        authorization: apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        route: 'otp',
        variables_values: otp,
        numbers: mobile,
      }),
    });
    if (!resp.ok) {
      throw new Error(`Fast2SMS OTP dispatch failed with HTTP ${resp.status}`);
    }
  }

  ephemeralChallengeStore.set(challengeId, {
    hmacDigest: digestOtp(challengeId, mobile, otp),
    expiresAt: Date.now() + expiresInSeconds * 1000,
    attempts: 0,
    mobile,
    provider: status.provider,
  });

  return {
    challengeId,
    provider: status.provider,
    verificationMethod: 'MOBILE_SMS_OTP',
    expiresInSeconds,
  };
}

export async function verifyRealOtp(
  challengeId: string,
  mobile: string,
  otpCode: string
): Promise<{
  verified: boolean;
  verificationMethod: VerificationMethod;
  verificationToken: string;
  verifiedAt: string;
}> {
  cleanupExpiredChallenges();
  const challenge = ephemeralChallengeStore.get(challengeId);
  if (!challenge || challenge.mobile !== mobile) {
    const err = new Error('OTP session expired or mobile number mismatch. Please request a new OTP.') as Error & {
      statusCode?: number;
    };
    err.statusCode = 400;
    throw err;
  }

  const status = getOtpProviderStatus();
  if (!status.configured && challenge.provider !== 'DEMO_PREVIEW') {
    const err = new Error(
      'Live OTP service credentials are not configured on the server.'
    ) as Error & { statusCode?: number };
    err.statusCode = 503;
    throw err;
  }

  if (challenge.expiresAt <= Date.now()) {
    ephemeralChallengeStore.delete(challengeId);
    const err = new Error('OTP has expired. Please request a new OTP.') as Error & { statusCode?: number };
    err.statusCode = 400;
    throw err;
  }

  if (challenge.attempts >= 5) {
    ephemeralChallengeStore.delete(challengeId);
    const err = new Error('Maximum verification attempts exceeded. Request a fresh OTP.') as Error & {
      statusCode?: number;
    };
    err.statusCode = 429;
    throw err;
  }

  challenge.attempts += 1;

  if (challenge.provider === 'TWILIO_VERIFY') {
    const sid = process.env.TWILIO_ACCOUNT_SID!.trim();
    const token = process.env.TWILIO_AUTH_TOKEN!.trim();
    const serviceSid = process.env.TWILIO_VERIFY_SERVICE_SID!.trim();
    const auth = Buffer.from(`${sid}:${token}`).toString('base64');

    const body = new URLSearchParams({
      To: `+91${mobile}`,
      Code: otpCode.trim(),
    });

    const resp = await fetch(
      `https://verify.twilio.com/v2/Services/${encodeURIComponent(serviceSid)}/VerificationCheck`,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: body.toString(),
      }
    );

    if (!resp.ok) {
      throw new Error('OTP verification failed with Twilio Verify.');
    }

    const data = (await resp.json()) as { status?: string };
    if (data.status !== 'approved') {
      const err = new Error('Invalid OTP code. Please check and try again.') as Error & { statusCode?: number };
      err.statusCode = 400;
      throw err;
    }

    ephemeralChallengeStore.delete(challengeId);
    const verifiedAt = new Date().toISOString();
    const verificationToken = signToken(
      {
        sub: mobile,
        role: 'otp_verified',
        meta: { method: 'MOBILE_SMS_OTP', verifiedAt },
      },
      3600
    );

    return {
      verified: true,
      verificationMethod: 'MOBILE_SMS_OTP',
      verificationToken,
      verifiedAt,
    };
  }

  if (challenge.provider === 'AADHAAR_AUA') {
    const apiUrl = process.env.AADHAAR_OTP_API_URL!.trim();
    const apiKey = process.env.AADHAAR_OTP_API_KEY!.trim();
    const resp = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        action: 'verify_otp',
        mobile,
        otp: otpCode.trim(),
        referenceId: challengeId,
      }),
    });
    if (!resp.ok) {
      const err = new Error('Invalid Aadhaar OTP or verification failed.') as Error & { statusCode?: number };
      err.statusCode = 400;
      throw err;
    }
    const result = (await resp.json()) as { verified?: boolean };
    if (!result.verified) {
      const err = new Error('Invalid Aadhaar OTP.') as Error & { statusCode?: number };
      err.statusCode = 400;
      throw err;
    }

    ephemeralChallengeStore.delete(challengeId);
    const verifiedAt = new Date().toISOString();
    const verificationToken = signToken(
      {
        sub: mobile,
        role: 'otp_verified',
        meta: { method: 'AADHAAR_OTP_AUTH', verifiedAt },
      },
      3600
    );
    return {
      verified: true,
      verificationMethod: 'AADHAAR_OTP_AUTH',
      verificationToken,
      verifiedAt,
    };
  }

  const candidateDigest = digestOtp(challengeId, mobile, otpCode.trim());
  const expectedBuf = Buffer.from(challenge.hmacDigest, 'hex');
  const candidateBuf = Buffer.from(candidateDigest, 'hex');
  if (expectedBuf.length !== candidateBuf.length || !crypto.timingSafeEqual(expectedBuf, candidateBuf)) {
    const err = new Error('Invalid OTP code. Please try again.') as Error & { statusCode?: number };
    err.statusCode = 400;
    throw err;
  }

  ephemeralChallengeStore.delete(challengeId);
  const verifiedAt = new Date().toISOString();
  const method: VerificationMethod =
    challenge.provider === 'DEMO_PREVIEW' ? 'DEMO_MOBILE_OTP' : 'MOBILE_SMS_OTP';
  const verificationToken = signToken(
    {
      sub: mobile,
      role: 'otp_verified',
      meta: { method, verifiedAt },
    },
    3600
  );

  return {
    verified: true,
    verificationMethod: method,
    verificationToken,
    verifiedAt,
  };
}
