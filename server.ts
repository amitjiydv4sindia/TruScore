import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import { db, UPLOAD_DIR, writeAuditLog } from './server/db.ts';
import {
  createRateLimiter,
  decryptBuffer,
  decryptText,
  encryptBuffer,
  encryptText,
  hasPersistentEncryptionKey,
  hashPassword,
  hashSha256,
  isAdultDob,
  isValidAadhaar,
  isValidEmail,
  isValidIndianMobile,
  isValidPan,
  maskAadhaar,
  maskMobile,
  maskPan,
  safeResolveUploadPath,
  signToken,
  timingSafeStringCompare,
  verifyPassword,
  verifyToken,
} from './server/security.ts';
import { dispatchRealOtp, getOtpProviderStatus, verifyRealOtp } from './server/otpService.ts';
import {
  createRazorpayOrder,
  isRazorpayConfigured,
  PLATFORM_FEE_INR,
  PLATFORM_FEE_PAISE,
  TRUSCORE_MERCHANT_NAME,
  TRUSCORE_UPI_ID,
  verifyRazorpayPaymentOnServer,
} from './server/razorpayService.ts';

const PORT = Number(process.env.PORT || 3000);
const ALLOWED_DOC_MIMES = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_ADMIN_STATUSES = new Set([
  'SUBMITTED',
  'UNDER_REVIEW',
  'APPROVED',
  'REJECTED',
  'DOCUMENTS_REQUESTED',
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024, // 5 MB max per document
    files: 4,
  },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_DOC_MIMES.has(file.mimetype)) {
      cb(new Error('Unsupported file format. Upload PDF, JPG, PNG, or WEBP only.'));
      return;
    }
    cb(null, true);
  },
});

function extractBearerToken(req: Request): string | null {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) return null;
  return auth.slice(7).trim();
}

function requireApplicantSession(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  const payload = token ? verifyToken(token, 'applicant_session') : null;
  if (!payload) {
    res.status(401).json({ error: 'Valid applicant session required.' });
    return;
  }
  const targetRef = req.params.draftRef || (req.body?.draftRef as string | undefined);
  if (targetRef && targetRef !== payload.sub) {
    res.status(403).json({ error: 'Session does not match requested application.' });
    return;
  }
  const row = db
    .prepare('SELECT draft_ref, applicant_session_hash FROM applications WHERE draft_ref = ?')
    .get(payload.sub) as { draft_ref: string; applicant_session_hash: string } | undefined;

  if (!row || row.applicant_session_hash !== hashSha256(token!)) {
    res.status(401).json({ error: 'Applicant session expired or invalid.' });
    return;
  }
  (req as Request & { draftRef?: string }).draftRef = payload.sub;
  next();
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  const payload = token ? verifyToken(token, 'admin') : null;
  if (!payload) {
    res.status(401).json({ error: 'Administrator authentication required.' });
    return;
  }
  next();
}

function isAdminPasscodeConfigured(): boolean {
  return Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
}

function hasClaimedAdmin(): boolean {
  const row = db.prepare('SELECT id FROM admin_credentials WHERE id = 1').get();
  return Boolean(row);
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  // Baseline security headers & scoped CORS for Capacitor Android APK without wildcard on auth routes
  const allowedOrigins = new Set<string>([
    'https://localhost',
    'http://localhost',
    'capacitor://localhost',
  ]);
  if (process.env.APP_URL?.trim()) {
    try {
      allowedOrigins.add(new URL(process.env.APP_URL.trim()).origin);
    } catch {
      // Ignore invalid APP_URL
    }
  }

  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin && allowedOrigins.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  const otpSendLimiter = createRateLimiter(5 * 60 * 1000, 6, 'otp-send');
  const otpVerifyLimiter = createRateLimiter(5 * 60 * 1000, 12, 'otp-verify');
  const adminAuthLimiter = createRateLimiter(10 * 60 * 1000, 10, 'admin-auth');

  // 1. Runtime configuration readiness (non-secret status only)
  app.get('/api/config/status', (_req, res) => {
    const otpStatus = getOtpProviderStatus();
    res.json({
      otp: otpStatus,
      razorpay: {
        configured: isRazorpayConfigured(),
        feeInr: PLATFORM_FEE_INR,
        upiId: TRUSCORE_UPI_ID,
        merchantName: TRUSCORE_MERCHANT_NAME,
      },
      security: {
        persistentEncryptionKey: hasPersistentEncryptionKey(),
      },
      admin: {
        envPasscodeConfigured: isAdminPasscodeConfigured(),
        adminClaimed: hasClaimedAdmin(),
      },
    });
  });

  // Reverse geocoding for Current Location option (strictly numeric lat/lon on allowlisted OSM endpoint)
  const locationLimiter = createRateLimiter(5 * 60 * 1000, 15, 'location-reverse');
  app.get('/api/location/reverse', locationLimiter, async (req, res) => {
    const lat = Number(req.query.lat);
    const lon = Number(req.query.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      res.status(400).json({ error: 'Valid latitude and longitude coordinates are required.' });
      return;
    }

    try {
      const url = new URL('https://nominatim.openstreetmap.org/reverse');
      url.searchParams.set('format', 'jsonv2');
      url.searchParams.set('lat', lat.toFixed(6));
      url.searchParams.set('lon', lon.toFixed(6));
      url.searchParams.set('addressdetails', '1');

      const resp = await fetch(url.toString(), {
        headers: {
          'User-Agent': 'TruScoreFinancePortal/1.0',
          'Accept-Language': 'en-IN,en',
        },
      });
      if (!resp.ok) {
        res.json({
          lat: Number(lat.toFixed(5)),
          lon: Number(lon.toFixed(5)),
          addressLine: '',
          city: '',
          state: '',
          pinCode: '',
          displayName: `${lat.toFixed(4)}, ${lon.toFixed(4)}`,
        });
        return;
      }

      const data = (await resp.json()) as {
        display_name?: string;
        address?: {
          house_number?: string;
          road?: string;
          suburb?: string;
          neighbourhood?: string;
          city?: string;
          town?: string;
          village?: string;
          state_district?: string;
          state?: string;
          postcode?: string;
        };
      };

      const addr = data.address || {};
      const streetParts = [addr.house_number, addr.road, addr.neighbourhood, addr.suburb].filter(Boolean);
      const city = addr.city || addr.town || addr.village || addr.state_district || '';
      const rawPin = (addr.postcode || '').replace(/\D/g, '').slice(0, 6);

      res.json({
        lat: Number(lat.toFixed(5)),
        lon: Number(lon.toFixed(5)),
        addressLine: streetParts.join(', '),
        city,
        state: addr.state || '',
        pinCode: rawPin,
        displayName: data.display_name || `${lat.toFixed(4)}, ${lon.toFixed(4)}`,
      });
    } catch {
      res.json({
        lat: Number(lat.toFixed(5)),
        lon: Number(lon.toFixed(5)),
        addressLine: '',
        city: '',
        state: '',
        pinCode: '',
        displayName: `${lat.toFixed(4)}, ${lon.toFixed(4)}`,
      });
    }
  });

  // 2. Real OTP Send (Twilio Verify / MSG91 / Fast2SMS / Authorized Aadhaar Gateway)
  app.post('/api/otp/send', otpSendLimiter, async (req, res) => {
    try {
      const mobile = String(req.body?.mobileNumber || '').replace(/\D/g, '');
      const aadhaarLast4 = req.body?.aadhaarLast4 ? String(req.body.aadhaarLast4).replace(/\D/g, '').slice(-4) : undefined;
      const allowDemo = Boolean(req.body?.demoMode);

      if (!isValidIndianMobile(mobile)) {
        res.status(400).json({ error: 'Enter a valid 10-digit Indian mobile number starting with 6-9.' });
        return;
      }

      const result = await dispatchRealOtp(mobile, aadhaarLast4, allowDemo);
      writeAuditLog('APPLICANT', 'OTP_DISPATCHED', undefined, `Mobile ${maskMobile(mobile)} via ${result.provider}`);
      res.json(result);
    } catch (err) {
      const e = err as Error & { statusCode?: number };
      res.status(e.statusCode || 502).json({
        error: e.message || 'Unable to dispatch OTP through configured gateway.',
      });
    }
  });

  // 3. Real OTP Verify
  app.post('/api/otp/verify', otpVerifyLimiter, async (req, res) => {
    try {
      const challengeId = String(req.body?.challengeId || '').trim();
      const mobile = String(req.body?.mobileNumber || '').replace(/\D/g, '');
      const otpCode = String(req.body?.otpCode || '').trim();

      if (!challengeId || !isValidIndianMobile(mobile) || !/^\d{4,8}$/.test(otpCode)) {
        res.status(400).json({ error: 'Valid challenge ID, mobile number, and numeric OTP code are required.' });
        return;
      }

      const result = await verifyRealOtp(challengeId, mobile, otpCode);
      writeAuditLog('APPLICANT', 'OTP_VERIFIED', undefined, `Mobile ${maskMobile(mobile)} verified via ${result.verificationMethod}`);
      res.json(result);
    } catch (err) {
      const e = err as Error & { statusCode?: number };
      res.status(e.statusCode || 400).json({
        error: e.message || 'OTP verification failed.',
      });
    }
  });

  // 4. Create Encrypted Application Draft (after mandatory fields + docs + verified OTP)
  app.post(
    '/api/applications/draft',
    upload.fields([
      { name: 'aadhaar_card', maxCount: 1 },
      { name: 'pan_card', maxCount: 1 },
      { name: 'income_proof', maxCount: 1 },
      { name: 'applicant_photo', maxCount: 1 },
    ]),
    (req, res) => {
      try {
        const body = req.body as Record<string, string>;
        const fullName = String(body.fullName || '').trim();
        const aadhaarDigits = String(body.aadhaarNumber || '').replace(/\D/g, '');
        const mobileNumber = String(body.mobileNumber || '').replace(/\D/g, '');
        const email = String(body.email || '').trim().toLowerCase();
        const dob = String(body.dob || '').trim();
        const addressLine = String(body.addressLine || '').trim();
        const city = String(body.city || '').trim();
        const state = String(body.state || '').trim();
        const pinCode = String(body.pinCode || '').replace(/\D/g, '');
        const education = String(body.education || '').trim();
        const employmentType = String(body.employmentType || '').trim();
        const employerName = String(body.employerName || '').trim();
        const designation = String(body.designation || '').trim();
        const experienceYears = String(body.experienceYears || '').trim();
        const monthlyIncome = Number(body.monthlyIncome);
        const loanPurpose = String(body.loanPurpose || '').trim();
        const loanAmount = Number(body.loanAmount);
        const loanTenureMonths = Number(body.loanTenureMonths);
        const panRequired = body.panRequired !== 'false';
        const panNumber = String(body.panNumber || '').trim().toUpperCase();
        const otpVerificationToken = String(body.otpVerificationToken || '').trim();

        // Server-side verification proof check (cannot be bypassed by client state)
        const verifiedProof = verifyToken(otpVerificationToken, 'otp_verified');
        if (!verifiedProof || verifiedProof.sub !== mobileNumber) {
          res.status(403).json({
            error: 'Verified mobile OTP proof is missing, expired, or does not match the mobile number.',
          });
          return;
        }

        // Validate all mandatory applicant fields
        if (fullName.length < 2) {
          res.status(400).json({ error: 'Full Name is required.' });
          return;
        }
        if (!isValidAadhaar(aadhaarDigits)) {
          res.status(400).json({ error: 'Valid 12-digit Aadhaar Number is required.' });
          return;
        }
        if (!isValidIndianMobile(mobileNumber)) {
          res.status(400).json({ error: 'Valid 10-digit Aadhaar-linked mobile number is required.' });
          return;
        }
        if (!isValidEmail(email)) {
          res.status(400).json({ error: 'Valid Email Address is required.' });
          return;
        }
        if (!isAdultDob(dob)) {
          res.status(400).json({ error: 'Applicant must be at least 18 years old with a valid Date of Birth.' });
          return;
        }
        if (addressLine.length < 5 || city.length < 2 || state.length < 2 || !/^\d{6}$/.test(pinCode)) {
          res.status(400).json({ error: 'Complete Full Address with a valid 6-digit PIN code is required.' });
          return;
        }
        if (!education || !employmentType || !employerName || !designation || !experienceYears) {
          res.status(400).json({ error: 'Educational Qualification and Employment Details are mandatory.' });
          return;
        }
        if (!Number.isFinite(monthlyIncome) || monthlyIncome <= 0) {
          res.status(400).json({ error: 'Valid Monthly Income is required.' });
          return;
        }
        if (!loanPurpose || !Number.isFinite(loanAmount) || loanAmount < 10000 || !Number.isFinite(loanTenureMonths) || loanTenureMonths < 3) {
          res.status(400).json({ error: 'Valid Loan Requirements (purpose, amount >= ₹10,000, tenure >= 3 months) are required.' });
          return;
        }
        if (panRequired && !isValidPan(panNumber)) {
          res.status(400).json({ error: 'Valid 10-character PAN (e.g., ABCDE1234F) is required.' });
          return;
        }
        if (!panRequired && panNumber && !isValidPan(panNumber)) {
          res.status(400).json({ error: 'Provided PAN format is invalid.' });
          return;
        }

        const files = (req.files || {}) as Record<string, Express.Multer.File[]>;
        const requiredDocTypes = panRequired
          ? ['aadhaar_card', 'pan_card', 'income_proof', 'applicant_photo']
          : ['aadhaar_card', 'income_proof', 'applicant_photo'];

        for (const docType of requiredDocTypes) {
          if (!files[docType] || files[docType].length === 0) {
            res.status(400).json({ error: `Required document upload missing: ${docType.replace('_', ' ')}` });
            return;
          }
        }

        const draftRef = `TSF-DRF-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
        const applicantSessionToken = signToken(
          { sub: draftRef, role: 'applicant_session' },
          7200
        );
        const now = new Date().toISOString();
        const verificationMethod = verifiedProof.meta?.method || 'MOBILE_SMS_OTP';
        const verifiedAt = verifiedProof.meta?.verifiedAt || now;

        const addressJson = JSON.stringify({ addressLine, city, state, pinCode });
        const encryptedAadhaar = encryptText(aadhaarDigits);
        const encryptedAddress = encryptText(addressJson);
        const encryptedPan = panNumber ? encryptText(panNumber) : null;
        const maskedPan = panNumber ? maskPan(panNumber) : null;

        db.prepare(`
          INSERT INTO applications (
            draft_ref, applicant_session_hash, full_name, aadhaar_encrypted, aadhaar_last4,
            mobile_number, mobile_verified, verification_method, mobile_verified_at,
            email, dob, address_encrypted, education, employment_type, employer_name,
            designation, experience_years, monthly_income, loan_purpose, loan_amount,
            loan_tenure_months, pan_required, pan_encrypted, pan_masked,
            application_status, payment_status, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          draftRef,
          hashSha256(applicantSessionToken),
          fullName,
          encryptedAadhaar,
          aadhaarDigits.slice(-4),
          mobileNumber,
          1,
          verificationMethod,
          verifiedAt,
          email,
          dob,
          encryptedAddress,
          education,
          employmentType,
          employerName,
          designation,
          experienceYears,
          monthlyIncome,
          loanPurpose,
          loanAmount,
          loanTenureMonths,
          panRequired ? 1 : 0,
          encryptedPan,
          maskedPan,
          'PAYMENT_PENDING',
          'UNPAID',
          now,
          now
        );

        const insertDoc = db.prepare(`
          INSERT INTO documents (
            draft_ref, doc_type, original_name, mime_type, file_size, encrypted_filename, uploaded_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?)
        `);

        for (const docType of Object.keys(files)) {
          const file = files[docType]?.[0];
          if (!file) continue;
          const encryptedFilename = `${draftRef}_${docType}_${crypto.randomUUID()}.enc`;
          const targetPath = safeResolveUploadPath(UPLOAD_DIR, encryptedFilename);
          const encryptedBuf = encryptBuffer(file.buffer);
          fs.writeFileSync(targetPath, encryptedBuf);

          insertDoc.run(
            draftRef,
            docType,
            path.basename(file.originalname),
            file.mimetype,
            file.size,
            encryptedFilename,
            now
          );
        }

        writeAuditLog('APPLICANT', 'APPLICATION_DRAFT_SUBMITTED', draftRef, `Verification=${verificationMethod}`);

        res.status(201).json({
          draftRef,
          applicantSessionToken,
          fullName,
          maskedAadhaar: maskAadhaar(aadhaarDigits),
          mobileVerified: true,
          verificationMethod,
          paymentStatus: 'UNPAID',
          applicationStatus: 'PAYMENT_PENDING',
        });
      } catch (err) {
        const e = err as Error;
        res.status(500).json({ error: e.message || 'Unable to store encrypted application draft.' });
      }
    }
  );

  // 5. Create Razorpay Order for ₹59 Platform Fee (prevents duplicate payments)
  app.post('/api/payments/create-order', requireApplicantSession, async (req, res) => {
    try {
      const draftRef = (req as Request & { draftRef?: string }).draftRef!;
      const appRow = db
        .prepare('SELECT draft_ref, full_name, email, mobile_number, payment_status FROM applications WHERE draft_ref = ?')
        .get(draftRef) as
        | { draft_ref: string; full_name: string; email: string; mobile_number: string; payment_status: string }
        | undefined;

      if (!appRow) {
        res.status(404).json({ error: 'Application draft not found.' });
        return;
      }

      if (appRow.payment_status === 'PAID') {
        res.status(409).json({ error: 'Platform fee of ₹59 has already been paid and verified for this application.' });
        return;
      }

      const existingPaid = db
        .prepare("SELECT razorpay_payment_id FROM payments WHERE draft_ref = ? AND status = 'PAID'")
        .get(draftRef) as { razorpay_payment_id: string } | undefined;

      if (existingPaid) {
        res.status(409).json({ error: 'Duplicate payment blocked: a verified payment already exists.' });
        return;
      }

      const order = await createRazorpayOrder(draftRef);
      const now = new Date().toISOString();

      db.prepare(`
        INSERT INTO payments (
          draft_ref, gateway, razorpay_order_id, amount_paise, currency, status, created_at
        ) VALUES (?, 'RAZORPAY', ?, ?, 'INR', 'CREATED', ?)
      `).run(draftRef, order.orderId, PLATFORM_FEE_PAISE, now);

      db.prepare("UPDATE applications SET payment_status = 'PENDING', updated_at = ? WHERE draft_ref = ?").run(
        now,
        draftRef
      );

      writeAuditLog('APPLICANT', 'RAZORPAY_ORDER_CREATED', draftRef, `Order ${order.orderId}`);

      res.json({
        orderId: order.orderId,
        amount: order.amount,
        currency: order.currency,
        keyId: order.keyId,
        merchantName: TRUSCORE_MERCHANT_NAME,
        upiId: TRUSCORE_UPI_ID,
        prefill: {
          name: appRow.full_name,
          email: appRow.email,
          contact: appRow.mobile_number,
        },
      });
    } catch (err) {
      const e = err as Error & { statusCode?: number };
      res.status(e.statusCode || 502).json({
        error: e.message || 'Unable to initialize Razorpay payment order.',
      });
    }
  });

  // 6. Server-side Razorpay Payment Verification (never accepts screenshots or raw UTR alone)
  app.post('/api/payments/verify', requireApplicantSession, async (req, res) => {
    try {
      const draftRef = (req as Request & { draftRef?: string }).draftRef!;
      const razorpayOrderId = String(req.body?.razorpay_order_id || '').trim();
      const razorpayPaymentId = String(req.body?.razorpay_payment_id || '').trim();
      const razorpaySignature = String(req.body?.razorpay_signature || '').trim();

      if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
        res.status(400).json({
          error: 'Incomplete Razorpay verification payload. Screenshots or manual UTR strings cannot be accepted as payment proof.',
        });
        return;
      }

      const orderRow = db
        .prepare('SELECT id, draft_ref, status FROM payments WHERE razorpay_order_id = ?')
        .get(razorpayOrderId) as { id: number; draft_ref: string; status: string } | undefined;

      if (!orderRow || orderRow.draft_ref !== draftRef) {
        res.status(404).json({ error: 'Payment order not found for this application.' });
        return;
      }

      if (orderRow.status === 'PAID') {
        res.status(409).json({ error: 'Payment for this order is already verified.' });
        return;
      }

      const replayCheck = db
        .prepare('SELECT id FROM payments WHERE razorpay_payment_id = ?')
        .get(razorpayPaymentId);
      if (replayCheck) {
        res.status(409).json({ error: 'Duplicate payment ID detected.' });
        return;
      }

      const verification = await verifyRazorpayPaymentOnServer({
        razorpayOrderId,
        razorpayPaymentId,
        razorpaySignature,
      });

      const now = new Date().toISOString();

      db.prepare(`
        UPDATE payments
        SET razorpay_payment_id = ?,
            razorpay_signature_verified = 1,
            gateway_api_verified = 1,
            payment_method = ?,
            upi_vpa = ?,
            status = 'PAID',
            verified_at = ?
        WHERE razorpay_order_id = ?
      `).run(razorpayPaymentId, verification.paymentMethod, verification.upiVpa, now, razorpayOrderId);

      db.prepare("UPDATE applications SET payment_status = 'PAID', updated_at = ? WHERE draft_ref = ?").run(
        now,
        draftRef
      );

      writeAuditLog('SYSTEM', 'PAYMENT_VERIFIED', draftRef, `Payment ${razorpayPaymentId} verified via Razorpay API`);

      res.json({
        verified: true,
        paymentStatus: 'PAID',
        razorpayOrderId,
        razorpayPaymentId,
        amountInr: PLATFORM_FEE_INR,
        paymentMethod: verification.paymentMethod,
        upiVpa: verification.upiVpa,
        verifiedAt: now,
      });
    } catch (err) {
      const e = err as Error & { statusCode?: number };
      res.status(e.statusCode || 400).json({
        error: e.message || 'Server payment verification failed.',
      });
    }
  });

  // 7. Record failed/cancelled Razorpay attempt to allow clean retry
  app.post('/api/payments/mark-failed', requireApplicantSession, (req, res) => {
    const draftRef = (req as Request & { draftRef?: string }).draftRef!;
    const razorpayOrderId = String(req.body?.razorpay_order_id || '').trim();
    const reason = String(req.body?.reason || 'Payment cancelled or failed at gateway').slice(0, 200);
    const now = new Date().toISOString();

    if (razorpayOrderId) {
      db.prepare(`
        UPDATE payments
        SET status = 'FAILED', failure_reason = ?
        WHERE razorpay_order_id = ? AND draft_ref = ? AND status != 'PAID'
      `).run(reason, razorpayOrderId, draftRef);
    }

    db.prepare(`
      UPDATE applications
      SET payment_status = CASE WHEN payment_status = 'PAID' THEN 'PAID' ELSE 'FAILED' END,
          updated_at = ?
      WHERE draft_ref = ?
    `).run(now, draftRef);

    writeAuditLog('APPLICANT', 'PAYMENT_FAILED_OR_CANCELLED', draftRef, reason);
    res.json({ recorded: true, retryAllowed: true });
  });

  // 8. Final Confirmation & Application ID Generation (only after server-verified payment)
  app.post('/api/applications/:draftRef/confirm', requireApplicantSession, (req, res) => {
    const draftRef = (req as Request & { draftRef?: string }).draftRef!;

    const appRow = db
      .prepare(`
        SELECT draft_ref, application_id, full_name, mobile_verified, verification_method,
               payment_status, application_status, submitted_at
        FROM applications WHERE draft_ref = ?
      `)
      .get(draftRef) as
      | {
          draft_ref: string;
          application_id: string | null;
          full_name: string;
          mobile_verified: number;
          verification_method: string;
          payment_status: string;
          application_status: string;
          submitted_at: string | null;
        }
      | undefined;

    if (!appRow) {
      res.status(404).json({ error: 'Application not found.' });
      return;
    }

    if (appRow.mobile_verified !== 1) {
      res.status(403).json({ error: 'Mobile OTP verification must be completed before final submission.' });
      return;
    }

    const verifiedPayment = db
      .prepare(`
        SELECT razorpay_payment_id, razorpay_order_id, verified_at, payment_method
        FROM payments
        WHERE draft_ref = ? AND status = 'PAID' AND razorpay_signature_verified = 1 AND gateway_api_verified = 1
        ORDER BY id DESC LIMIT 1
      `)
      .get(draftRef) as
      | {
          razorpay_payment_id: string;
          razorpay_order_id: string;
          verified_at: string;
          payment_method: string | null;
        }
      | undefined;

    if (appRow.payment_status !== 'PAID' || !verifiedPayment) {
      res.status(402).json({
        error: 'Verified ₹59 platform fee payment is required before confirming submission.',
      });
      return;
    }

    // Idempotent return if already confirmed
    if (appRow.application_id) {
      res.json({
        applicationId: appRow.application_id,
        applicantName: appRow.full_name,
        submittedAt: appRow.submitted_at,
        paymentStatus: 'PAID',
        amountInr: PLATFORM_FEE_INR,
        applicationStatus: appRow.application_status,
        razorpayPaymentId: verifiedPayment.razorpay_payment_id,
        verificationMethod: appRow.verification_method,
      });
      return;
    }

    const year = new Date().getFullYear();
    const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
    const applicationId = `TSF-${year}-${suffix}`;
    const now = new Date().toISOString();

    db.prepare(`
      UPDATE applications
      SET application_id = ?,
          application_status = 'SUBMITTED',
          submitted_at = ?,
          updated_at = ?
      WHERE draft_ref = ?
    `).run(applicationId, now, now, draftRef);

    db.prepare('UPDATE payments SET application_id = ? WHERE draft_ref = ? AND status = ?').run(
      applicationId,
      draftRef,
      'PAID'
    );

    writeAuditLog('APPLICANT', 'APPLICATION_CONFIRMED', applicationId, `Payment ${verifiedPayment.razorpay_payment_id}`);

    res.json({
      applicationId,
      applicantName: appRow.full_name,
      submittedAt: now,
      paymentStatus: 'PAID',
      amountInr: PLATFORM_FEE_INR,
      applicationStatus: 'SUBMITTED',
      razorpayPaymentId: verifiedPayment.razorpay_payment_id,
      verificationMethod: appRow.verification_method,
    });
  });

  // 9. Public Application Status Tracker (strictly excludes PII/Aadhaar/PAN/Docs)
  app.get('/api/applications/track/:applicationId', (req, res) => {
    const applicationId = String(req.params.applicationId || '').trim().toUpperCase();
    if (!/^TSF-\d{4}-[A-F0-9]{6}$/.test(applicationId)) {
      res.status(400).json({ error: 'Enter a valid Application ID (e.g., TSF-2026-A1B2C3).' });
      return;
    }

    const row = db
      .prepare(`
        SELECT application_id, full_name, verification_method, loan_amount, loan_tenure_months,
               payment_status, application_status, submitted_at, updated_at
        FROM applications WHERE application_id = ?
      `)
      .get(applicationId) as Record<string, unknown> | undefined;

    if (!row) {
      res.status(404).json({ error: 'No submitted application found with that Application ID.' });
      return;
    }

    res.json({
      applicationId: row.application_id,
      applicantName: row.full_name,
      verificationMethod: row.verification_method,
      loanAmount: row.loan_amount,
      loanTenureMonths: row.loan_tenure_months,
      paymentStatus: row.payment_status,
      applicationStatus: row.application_status,
      submittedAt: row.submitted_at,
      updatedAt: row.updated_at,
    });
  });

  // 10. Admin First-Run Claim (only when ADMIN_PASSCODE env is unset and no admin claimed yet)
  app.post('/api/admin/bootstrap', adminAuthLimiter, (req, res) => {
    if (isAdminPasscodeConfigured()) {
      res.status(403).json({
        error: 'ADMIN_PASSCODE is configured via server secrets. Use the configured passcode to sign in.',
      });
      return;
    }
    if (hasClaimedAdmin()) {
      res.status(403).json({
        error: 'Administrator passcode has already been claimed.',
      });
      return;
    }

    const password = String(req.body?.password || '');
    if (password.length < 8) {
      res.status(400).json({ error: 'Admin password must be at least 8 characters.' });
      return;
    }

    const passwordHash = hashPassword(password);
    const now = new Date().toISOString();

    try {
      db.prepare('INSERT INTO admin_credentials (id, password_hash, claimed_at) VALUES (1, ?, ?)').run(
        passwordHash,
        now
      );
    } catch {
      res.status(403).json({ error: 'Administrator passcode has already been claimed.' });
      return;
    }

    const token = signToken({ sub: 'admin', role: 'admin' }, 4 * 3600);
    writeAuditLog('ADMIN', 'ADMIN_ACCOUNT_CLAIMED');
    res.status(201).json({ token });
  });

  // 11. Admin Login
  app.post('/api/admin/login', adminAuthLimiter, (req, res) => {
    const password = String(req.body?.password || '');
    if (!password) {
      res.status(400).json({ error: 'Passcode is required.' });
      return;
    }

    const envPasscode = process.env.ADMIN_PASSCODE?.trim();
    if (envPasscode) {
      if (!timingSafeStringCompare(password, envPasscode)) {
        res.status(401).json({ error: 'Invalid administrator passcode.' });
        return;
      }
      const token = signToken({ sub: 'admin', role: 'admin' }, 4 * 3600);
      writeAuditLog('ADMIN', 'ADMIN_LOGIN_SUCCESS');
      res.json({ token });
      return;
    }

    const row = db
      .prepare('SELECT password_hash FROM admin_credentials WHERE id = 1')
      .get() as { password_hash: string } | undefined;

    if (!row) {
      res.status(409).json({
        error: 'No administrator passcode configured yet. Complete initial admin setup first.',
        needsBootstrap: true,
      });
      return;
    }

    if (!verifyPassword(password, row.password_hash)) {
      res.status(401).json({ error: 'Invalid administrator passcode.' });
      return;
    }

    const token = signToken({ sub: 'admin', role: 'admin' }, 4 * 3600);
    writeAuditLog('ADMIN', 'ADMIN_LOGIN_SUCCESS');
    res.json({ token });
  });

  // 12. Admin Applications List
  app.get('/api/admin/applications', requireAdmin, (req, res) => {
    const statusFilter = String(req.query.status || 'ALL').toUpperCase();
    const q = String(req.query.q || '').trim().toLowerCase();

    const rows = db
      .prepare(`
        SELECT a.draft_ref, a.application_id, a.full_name, a.aadhaar_last4, a.mobile_number,
               a.mobile_verified, a.verification_method, a.email, a.loan_purpose, a.loan_amount,
               a.loan_tenure_months, a.monthly_income, a.application_status, a.payment_status,
               a.created_at, a.submitted_at, a.updated_at,
               (SELECT COUNT(*) FROM documents d WHERE d.draft_ref = a.draft_ref) AS doc_count,
               (SELECT razorpay_payment_id FROM payments p WHERE p.draft_ref = a.draft_ref AND p.status = 'PAID' ORDER BY p.id DESC LIMIT 1) AS razorpay_payment_id
        FROM applications a
        ORDER BY a.id DESC
      `)
      .all() as Array<Record<string, unknown>>;

    const filtered = rows.filter((row) => {
      if (statusFilter !== 'ALL' && String(row.application_status) !== statusFilter) {
        return false;
      }
      if (q) {
        const hay = [
          row.application_id,
          row.draft_ref,
          row.full_name,
          row.mobile_number,
          row.email,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const formatted = filtered.map((row) => ({
      draftRef: row.draft_ref,
      applicationId: row.application_id,
      fullName: row.full_name,
      maskedAadhaar: `XXXX XXXX ${String(row.aadhaar_last4 || 'XXXX')}`,
      mobileNumber: row.mobile_number,
      mobileVerified: row.mobile_verified === 1,
      verificationMethod: row.verification_method,
      email: row.email,
      loanPurpose: row.loan_purpose,
      loanAmount: row.loan_amount,
      loanTenureMonths: row.loan_tenure_months,
      monthlyIncome: row.monthly_income,
      applicationStatus: row.application_status,
      paymentStatus: row.payment_status,
      razorpayPaymentId: row.razorpay_payment_id,
      docCount: row.doc_count,
      createdAt: row.created_at,
      submittedAt: row.submitted_at,
      updatedAt: row.updated_at,
    }));

    const metrics = {
      total: rows.length,
      submitted: rows.filter((r) => r.application_status === 'SUBMITTED').length,
      underReview: rows.filter((r) => r.application_status === 'UNDER_REVIEW').length,
      approved: rows.filter((r) => r.application_status === 'APPROVED').length,
      paidCount: rows.filter((r) => r.payment_status === 'PAID').length,
      totalFeeCollectedInr: rows.filter((r) => r.payment_status === 'PAID').length * PLATFORM_FEE_INR,
    };

    res.json({ applications: formatted, metrics });
  });

  // 13. Admin Application Detail (decrypts fields only for authenticated admin)
  app.get('/api/admin/applications/:draftRef', requireAdmin, (req, res) => {
    const draftRef = String(req.params.draftRef || '').trim();
    const row = db
      .prepare('SELECT * FROM applications WHERE draft_ref = ?')
      .get(draftRef) as Record<string, unknown> | undefined;

    if (!row) {
      res.status(404).json({ error: 'Application not found.' });
      return;
    }

    let address: Record<string, string> = {};
    let decryptedPan: string | null = null;
    let decryptionWarning: string | null = null;

    try {
      address = JSON.parse(decryptText(String(row.address_encrypted))) as Record<string, string>;
      if (row.pan_encrypted) {
        decryptedPan = decryptText(String(row.pan_encrypted));
      }
    } catch {
      decryptionWarning = 'Encrypted fields were saved under a prior ephemeral key; configure ENCRYPTION_KEY in Secrets to persist across restarts.';
    }

    const documents = db
      .prepare(
        'SELECT id, doc_type, original_name, mime_type, file_size, uploaded_at FROM documents WHERE draft_ref = ? ORDER BY id ASC'
      )
      .all(draftRef);

    const payments = db
      .prepare(`
        SELECT id, gateway, razorpay_order_id, razorpay_payment_id, razorpay_signature_verified,
               gateway_api_verified, amount_paise, currency, payment_method, upi_vpa,
               status, failure_reason, created_at, verified_at
        FROM payments WHERE draft_ref = ? ORDER BY id DESC
      `)
      .all(draftRef);

    res.json({
      application: {
        draftRef: row.draft_ref,
        applicationId: row.application_id,
        fullName: row.full_name,
        maskedAadhaar: maskAadhaar(String(row.aadhaar_last4 || '')),
        mobileNumber: row.mobile_number,
        mobileVerified: row.mobile_verified === 1,
        verificationMethod: row.verification_method,
        mobileVerifiedAt: row.mobile_verified_at,
        email: row.email,
        dob: row.dob,
        address,
        education: row.education,
        employmentType: row.employment_type,
        employerName: row.employer_name,
        designation: row.designation,
        experienceYears: row.experience_years,
        monthlyIncome: row.monthly_income,
        loanPurpose: row.loan_purpose,
        loanAmount: row.loan_amount,
        loanTenureMonths: row.loan_tenure_months,
        panRequired: row.pan_required === 1,
        panNumber: decryptedPan || row.pan_masked,
        applicationStatus: row.application_status,
        paymentStatus: row.payment_status,
        adminNotes: row.admin_notes,
        createdAt: row.created_at,
        submittedAt: row.submitted_at,
        updatedAt: row.updated_at,
      },
      documents,
      payments,
      decryptionWarning,
    });
  });

  // 14. Admin Encrypted Document Download
  app.get('/api/admin/documents/:docId/download', requireAdmin, (req, res) => {
    const docId = Number(req.params.docId);
    if (!Number.isInteger(docId) || docId <= 0) {
      res.status(400).json({ error: 'Invalid document ID.' });
      return;
    }

    const doc = db
      .prepare('SELECT draft_ref, original_name, mime_type, encrypted_filename FROM documents WHERE id = ?')
      .get(docId) as
      | { draft_ref: string; original_name: string; mime_type: string; encrypted_filename: string }
      | undefined;

    if (!doc) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }

    try {
      const targetPath = safeResolveUploadPath(UPLOAD_DIR, doc.encrypted_filename);
      if (!fs.existsSync(targetPath)) {
        res.status(404).json({ error: 'Encrypted file missing from storage.' });
        return;
      }
      const encryptedBuf = fs.readFileSync(targetPath);
      const decryptedBuf = decryptBuffer(encryptedBuf);
      const safeDownloadName = doc.original_name.replace(/[^a-zA-Z0-9._-]/g, '_');

      writeAuditLog('ADMIN', 'DOCUMENT_ACCESSED', doc.draft_ref, `Document #${docId}`);

      res.setHeader('Content-Type', doc.mime_type);
      res.setHeader('Content-Disposition', `attachment; filename="${safeDownloadName}"`);
      res.send(decryptedBuf);
    } catch {
      res.status(500).json({ error: 'Unable to decrypt document. Check ENCRYPTION_KEY consistency.' });
    }
  });

  // 15. Admin Update Application Status
  app.patch('/api/admin/applications/:draftRef/status', requireAdmin, (req, res) => {
    const draftRef = String(req.params.draftRef || '').trim();
    const status = String(req.body?.status || '').trim().toUpperCase();
    const adminNotes = String(req.body?.adminNotes || '').trim().slice(0, 1000);

    if (!ALLOWED_ADMIN_STATUSES.has(status)) {
      res.status(400).json({ error: 'Invalid application status value.' });
      return;
    }

    const existing = db
      .prepare('SELECT draft_ref FROM applications WHERE draft_ref = ?')
      .get(draftRef);
    if (!existing) {
      res.status(404).json({ error: 'Application not found.' });
      return;
    }

    const now = new Date().toISOString();
    db.prepare(
      'UPDATE applications SET application_status = ?, admin_notes = ?, updated_at = ? WHERE draft_ref = ?'
    ).run(status, adminNotes || null, now, draftRef);

    writeAuditLog('ADMIN', 'STATUS_UPDATED', draftRef, `Status=${status}`);
    res.json({ updated: true, applicationStatus: status, adminNotes, updatedAt: now });
  });

  // 16. Admin Payments Ledger
  app.get('/api/admin/payments', requireAdmin, (_req, res) => {
    const rows = db
      .prepare(`
        SELECT p.id, p.draft_ref, p.application_id, a.full_name, p.gateway,
               p.razorpay_order_id, p.razorpay_payment_id, p.razorpay_signature_verified,
               p.gateway_api_verified, p.amount_paise, p.currency, p.payment_method,
               p.upi_vpa, p.status, p.failure_reason, p.created_at, p.verified_at
        FROM payments p
        LEFT JOIN applications a ON a.draft_ref = p.draft_ref
        ORDER BY p.id DESC
      `)
      .all();
    res.json({ payments: rows });
  });

  // Multer & Express error handler
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof multer.MulterError) {
      res.status(400).json({ error: `File upload error: ${err.message}` });
      return;
    }
    res.status(400).json({ error: err.message || 'Request failed.' });
  });

  // Vite dev middleware or static production serving
  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TruScore Finance server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start TruScore Finance server:', err);
  process.exit(1);
});
