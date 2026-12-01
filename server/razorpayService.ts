import crypto from 'node:crypto';

export const PLATFORM_FEE_INR = 59;
export const PLATFORM_FEE_PAISE = 5900;
export const TRUSCORE_UPI_ID = '9241287617-e253@ybl';
export const TRUSCORE_MERCHANT_NAME = 'TruScore Finance';

export function isRazorpayConfigured(): boolean {
  return Boolean(process.env.RAZORPAY_KEY_ID?.trim() && process.env.RAZORPAY_KEY_SECRET?.trim());
}

function getRazorpayAuthHeader(): string {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim();
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
  if (!keyId || !keySecret) {
    const err = new Error(
      'Razorpay API credentials (RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET) are not configured on the server. Simulated payment verification is strictly disabled.'
    ) as Error & { statusCode?: number };
    err.statusCode = 503;
    throw err;
  }
  return `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`;
}

export async function createRazorpayOrder(draftRef: string): Promise<{
  orderId: string;
  amount: number;
  currency: string;
  keyId: string;
}> {
  const authHeader = getRazorpayAuthHeader();
  const keyId = process.env.RAZORPAY_KEY_ID!.trim();

  const resp = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      Authorization: authHeader,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: PLATFORM_FEE_PAISE,
      currency: 'INR',
      receipt: draftRef,
      notes: {
        app_name: TRUSCORE_MERCHANT_NAME,
        purpose: 'One-Time Platform Fee',
        upi_vpa: TRUSCORE_UPI_ID,
      },
    }),
  });

  if (!resp.ok) {
    const bodyText = await resp.text();
    throw new Error(`Razorpay order creation failed (${resp.status}): ${bodyText.slice(0, 180)}`);
  }

  const order = (await resp.json()) as { id: string; amount: number; currency: string };
  return {
    orderId: order.id,
    amount: order.amount,
    currency: order.currency,
    keyId,
  };
}

export async function verifyRazorpayPaymentOnServer(params: {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
}): Promise<{
  verified: boolean;
  paymentMethod: string;
  upiVpa: string | null;
  status: string;
}> {
  const authHeader = getRazorpayAuthHeader();
  const keySecret = process.env.RAZORPAY_KEY_SECRET!.trim();

  // 1. Cryptographic HMAC-SHA256 signature verification
  const expectedSignature = crypto
    .createHmac('sha256', keySecret)
    .update(`${params.razorpayOrderId}|${params.razorpayPaymentId}`)
    .digest('hex');

  const expectedBuf = Buffer.from(expectedSignature, 'utf8');
  const providedBuf = Buffer.from(params.razorpaySignature.trim(), 'utf8');
  if (expectedBuf.length !== providedBuf.length || !crypto.timingSafeEqual(expectedBuf, providedBuf)) {
    const err = new Error('Invalid Razorpay payment signature.') as Error & { statusCode?: number };
    err.statusCode = 400;
    throw err;
  }

  // 2. Live server-to-server verification against Razorpay Payments API
  const paymentResp = await fetch(
    `https://api.razorpay.com/v1/payments/${encodeURIComponent(params.razorpayPaymentId)}`,
    {
      method: 'GET',
      headers: {
        Authorization: authHeader,
      },
    }
  );

  if (!paymentResp.ok) {
    throw new Error(`Failed to fetch payment record from Razorpay (${paymentResp.status}).`);
  }

  let payment = (await paymentResp.json()) as {
    id: string;
    order_id: string;
    amount: number;
    currency: string;
    status: string;
    method?: string;
    vpa?: string;
  };

  if (payment.order_id !== params.razorpayOrderId) {
    const err = new Error('Payment order mismatch detected.') as Error & { statusCode?: number };
    err.statusCode = 400;
    throw err;
  }

  if (payment.amount !== PLATFORM_FEE_PAISE || payment.currency !== 'INR') {
    const err = new Error('Payment amount or currency does not match ₹59 INR.') as Error & {
      statusCode?: number;
    };
    err.statusCode = 400;
    throw err;
  }

  // Capture if payment is authorized but not auto-captured
  if (payment.status === 'authorized') {
    const captureResp = await fetch(
      `https://api.razorpay.com/v1/payments/${encodeURIComponent(params.razorpayPaymentId)}/capture`,
      {
        method: 'POST',
        headers: {
          Authorization: authHeader,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: PLATFORM_FEE_PAISE,
          currency: 'INR',
        }),
      }
    );
    if (!captureResp.ok) {
      throw new Error('Authorized payment could not be captured on Razorpay.');
    }
    payment = (await captureResp.json()) as typeof payment;
  }

  if (payment.status !== 'captured') {
    const err = new Error(`Payment is not captured (current status: ${payment.status}).`) as Error & {
      statusCode?: number;
    };
    err.statusCode = 400;
    throw err;
  }

  return {
    verified: true,
    paymentMethod: payment.method || 'upi',
    upiVpa: payment.vpa || null,
    status: payment.status,
  };
}
