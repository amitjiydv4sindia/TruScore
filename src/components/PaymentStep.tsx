import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { apiUrl } from '../lib/api';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  RefreshCw,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import type {
  DraftSessionState,
  RuntimeConfigStatus,
  VerifiedPaymentState,
} from '../types/application';

interface PaymentStepProps {
  draft: DraftSessionState;
  config: RuntimeConfigStatus | null;
  verifiedPayment: VerifiedPaymentState | null;
  onPaymentVerified: (payment: VerifiedPaymentState) => void;
  onConfirmAndSubmit: () => Promise<void>;
  confirming: boolean;
  confirmError: string | null;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
      on: (event: string, handler: (resp: { error?: { description?: string } }) => void) => void;
    };
  }
}

const UPI_ID = '9241287617-e253@ybl';
const FEE_INR = 59;

function loadRazorpayCheckoutScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (window.Razorpay) {
      resolve(true);
      return;
    }
    const existing = document.querySelector<HTMLScriptElement>('script[data-razorpay-sdk="true"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(Boolean(window.Razorpay)));
      existing.addEventListener('error', () => resolve(false));
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.dataset.razorpaySdk = 'true';
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export function PaymentStep({
  draft,
  config,
  verifiedPayment,
  onPaymentVerified,
  onConfirmAndSubmit,
  confirming,
  confirmError,
}: PaymentStepProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [canRetry, setCanRetry] = useState(false);

  const upiQuery = new URLSearchParams({
    pa: UPI_ID,
    pn: 'TruScore Finance',
    am: '59.00',
    cu: 'INR',
    tn: `TruScore Fee ${draft.draftRef}`,
  }).toString();

  const genericUpiUri = `upi://pay?${upiQuery}`;
  const phonePeUri = `phonepe://pay?${upiQuery}`;
  const gpayUri = `tez://upi/pay?${upiQuery}`;
  const paytmUri = `paytmmp://pay?${upiQuery}`;

  useEffect(() => {
    QRCode.toDataURL(genericUpiUri, {
      width: 200,
      margin: 2,
      color: { dark: '#0F172A', light: '#FFFFFF' },
    })
      .then((url) => setQrDataUrl(url))
      .catch(() => setQrDataUrl(''));
  }, [genericUpiUri]);

  const handleCopyUpi = async () => {
    try {
      await navigator.clipboard.writeText(UPI_ID);
      setCopiedUpi(true);
      window.setTimeout(() => setCopiedUpi(false), 2000);
    } catch {
      setCopiedUpi(false);
    }
  };

  const handlePayWithRazorpay = async () => {
    if (verifiedPayment?.verified) return;

    setPaymentError(null);
    setCanRetry(false);
    setProcessing(true);

    try {
      const sdkLoaded = await loadRazorpayCheckoutScript();
      if (!sdkLoaded || !window.Razorpay) {
        setPaymentError(
          'Unable to load Razorpay Checkout SDK. Verify network connectivity and try again.'
        );
        setCanRetry(true);
        setProcessing(false);
        return;
      }

      const orderResp = await fetch(apiUrl('/api/payments/create-order'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${draft.applicantSessionToken}`,
        },
        body: JSON.stringify({ draftRef: draft.draftRef }),
      });

      const orderData = (await orderResp.json()) as {
        orderId?: string;
        amount?: number;
        currency?: string;
        keyId?: string;
        merchantName?: string;
        prefill?: { name?: string; email?: string; contact?: string };
        error?: string;
      };

      if (!orderResp.ok || !orderData.orderId || !orderData.keyId) {
        setPaymentError(orderData.error || 'Could not initiate payment order.');
        setCanRetry(true);
        setProcessing(false);
        return;
      }

      const rzp = new window.Razorpay({
        key: orderData.keyId,
        amount: orderData.amount,
        currency: orderData.currency || 'INR',
        name: 'TruScore Finance',
        description: 'One-Time Platform Fee (₹59)',
        order_id: orderData.orderId,
        prefill: {
          name: orderData.prefill?.name || draft.fullName,
          email: orderData.prefill?.email || '',
          contact: orderData.prefill?.contact || '',
        },
        theme: {
          color: '#0F766E',
        },
        config: {
          display: {
            blocks: {
              upi: {
                name: 'Pay via UPI (PhonePe, Google Pay, Paytm)',
                instruments: [{ method: 'upi' }],
              },
            },
            sequence: ['block.upi'],
            preferences: {
              show_default_blocks: true,
            },
          },
        },
        modal: {
          ondismiss: async () => {
            await fetch(apiUrl('/api/payments/mark-failed'), {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${draft.applicantSessionToken}`,
              },
              body: JSON.stringify({
                razorpay_order_id: orderData.orderId,
                reason: 'Checkout dismissed by applicant before completion',
              }),
            }).catch(() => undefined);
            setPaymentError('Payment was cancelled before completion. You may retry safely.');
            setCanRetry(true);
            setProcessing(false);
          },
        },
        handler: async (response: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          try {
            const verifyResp = await fetch(apiUrl('/api/payments/verify'), {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${draft.applicantSessionToken}`,
              },
              body: JSON.stringify({
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
              }),
            });

            const verifyData = (await verifyResp.json()) as VerifiedPaymentState & {
              error?: string;
            };

            if (!verifyResp.ok || !verifyData.verified) {
              setPaymentError(
                verifyData.error || 'Server payment verification failed. Please retry.'
              );
              setCanRetry(true);
              setProcessing(false);
              return;
            }

            onPaymentVerified(verifyData);
            setProcessing(false);
          } catch {
            setPaymentError('Network error during server-side payment verification.');
            setCanRetry(true);
            setProcessing(false);
          }
        },
      });

      rzp.on('payment.failed', async (failResp) => {
        const desc = failResp.error?.description || 'Payment failed at gateway';
        await fetch(apiUrl('/api/payments/mark-failed'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${draft.applicantSessionToken}`,
          },
          body: JSON.stringify({
            razorpay_order_id: orderData.orderId,
            reason: desc,
          }),
        }).catch(() => undefined);
        setPaymentError(`Payment failed: ${desc}. You may retry payment.`);
        setCanRetry(true);
        setProcessing(false);
      });

      rzp.open();
    } catch {
      setPaymentError('Unexpected error initializing Razorpay Checkout.');
      setCanRetry(true);
      setProcessing(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-start">
      <div className="lg:col-span-7 space-y-6">
        {/* Platform Fee Breakdown Card */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 md:p-8">
          <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-5">
            <div>
              <h2 className="font-display text-xl font-semibold text-slate-900">
                Platform Fee Summary
              </h2>
              <p className="mt-1.5 text-sm text-slate-600">
                To proceed with your application, please pay a one-time platform fee of ₹59.
              </p>
            </div>
            <img
              src="/assets/aistudio/truscore_b9fe4fa0.jpeg"
              alt="TruScore Finance Logo"
              referrerPolicy="no-referrer"
              className="h-12 w-12 rounded-lg object-contain border border-slate-200 bg-white shrink-0"
            />
          </div>

          <dl className="mt-5 divide-y divide-slate-100 text-sm">
            <div className="flex items-center justify-between py-3">
              <dt className="text-slate-500">App Name</dt>
              <dd className="font-semibold text-slate-900">TruScore Finance</dd>
            </div>
            <div className="flex items-center justify-between py-3">
              <dt className="text-slate-500">Application Draft Reference</dt>
              <dd className="font-mono text-xs font-medium text-slate-700">{draft.draftRef}</dd>
            </div>
            <div className="flex items-center justify-between py-3">
              <dt className="text-slate-500">One-Time Platform Fee</dt>
              <dd className="font-mono font-semibold text-slate-900 tabular-nums">₹{FEE_INR}</dd>
            </div>
            <div className="flex items-center justify-between pt-4 pb-1 text-base">
              <dt className="font-semibold text-slate-900">Total Payable</dt>
              <dd className="font-mono text-xl font-bold text-teal-800 tabular-nums">₹{FEE_INR}</dd>
            </div>
          </dl>

          {config && !config.razorpay.configured && !verifiedPayment && (
            <div className="mt-6 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
              <div className="flex items-start gap-3">
                <AlertTriangle className="h-5 w-5 shrink-0 text-amber-700 mt-0.5" />
                <div>
                  <p className="font-semibold">Razorpay Server Credentials Required</p>
                  <p className="mt-1 text-xs leading-relaxed text-amber-800">
                    TruScore Finance requires live Razorpay API verification (<span className="font-mono">RAZORPAY_KEY_ID</span> and <span className="font-mono">RAZORPAY_KEY_SECRET</span>) in server secrets. Payment success is never simulated.
                  </p>
                </div>
              </div>
            </div>
          )}

          {paymentError && (
            <div role="alert" className="mt-6 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
              {paymentError}
            </div>
          )}

          {verifiedPayment?.verified ? (
            <div className="mt-6 rounded-lg border border-emerald-200 bg-emerald-50 p-5">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-700 mt-0.5" />
                <div className="space-y-1 text-sm">
                  <p className="font-semibold text-emerald-900">
                    ₹59 Payment Verified on Server
                  </p>
                  <p className="text-xs text-emerald-800">
                    Razorpay Payment ID:{' '}
                    <span className="font-mono font-semibold">{verifiedPayment.razorpayPaymentId}</span>
                  </p>
                  <p className="text-xs text-emerald-800">
                    Duplicate payments are automatically locked for this application.
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={processing}
                onClick={handlePayWithRazorpay}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-teal-700 px-6 py-3 text-sm font-bold text-white transition-colors hover:bg-teal-800 disabled:opacity-60 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2"
              >
                {processing ? (
                  <>
                    <RefreshCw className="h-4 w-4 animate-spin" />
                    Processing Verification...
                  </>
                ) : canRetry ? (
                  'Retry Pay ₹59'
                ) : (
                  'Pay ₹59'
                )}
              </button>
              <span className="text-xs text-slate-500">
                Secured by Razorpay Server-Side Signature &amp; API Verification
              </span>
            </div>
          )}
        </section>

        {confirmError && (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-800">
            {confirmError}
          </div>
        )}

        {/* Final Submission CTA after verified payment */}
        {verifiedPayment?.verified && (
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 rounded-xl border border-teal-200 bg-white p-6">
            <div>
              <p className="font-display text-base font-semibold text-slate-900">
                Payment Confirmed — Ready for Final Submission
              </p>
              <p className="mt-0.5 text-sm text-slate-500">
                Click below to generate your unique TruScore Finance Application ID.
              </p>
            </div>
            <button
              type="button"
              disabled={confirming}
              onClick={onConfirmAndSubmit}
              className="rounded-lg bg-teal-700 px-6 py-3 text-sm font-bold tracking-wide text-white transition-colors hover:bg-teal-800 disabled:opacity-60 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2"
            >
              {confirming ? 'Generating Application ID...' : 'CONFIRM & SUBMIT APPLICATION'}
            </button>
          </div>
        )}
      </div>

      {/* Right Column: UPI ID, QR Code & Supported Apps */}
      <aside className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-6 space-y-5">
        <div className="border-b border-slate-100 pb-4">
          <h3 className="font-display text-base font-semibold text-slate-900">
            UPI Payment Details
          </h3>
          <p className="mt-1 text-xs text-slate-500">
            Supports PhonePe, Google Pay, Paytm, and standard BHIM UPI apps.
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
          <p className="text-xs font-medium text-slate-500">Official TruScore Finance UPI ID</p>
          <div className="mt-1.5 flex items-center justify-between gap-2">
            <code className="font-mono text-sm font-semibold text-slate-900 select-all">
              {UPI_ID}
            </code>
            <button
              type="button"
              onClick={handleCopyUpi}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0"
            >
              {copiedUpi ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-700" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Copy UPI ID
                </>
              )}
            </button>
          </div>
        </div>

        {/* UPI QR Code */}
        <div className="flex flex-col items-center rounded-lg border border-slate-200 bg-white p-5">
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt="TruScore Finance ₹59 UPI QR Code"
              referrerPolicy="no-referrer"
              className="h-44 w-44 rounded border border-slate-100"
            />
          ) : (
            <div className="flex h-44 w-44 items-center justify-center rounded border border-slate-200 bg-slate-50 text-xs text-slate-500">
              Generating UPI QR...
            </div>
          )}
          <p className="mt-3 text-xs font-medium text-slate-700">
            Scan with PhonePe, Google Pay, or Paytm · ₹59.00
          </p>
        </div>

        {/* Direct UPI Intent Links */}
        <div className="space-y-2.5">
          <a
            href={genericUpiUri}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 transition-colors"
          >
            <Smartphone className="h-4 w-4 text-teal-700" />
            Pay via UPI
            <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
          </a>

          <div className="grid grid-cols-3 gap-2">
            <a
              href={phonePeUri}
              className="flex items-center justify-center rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors whitespace-nowrap"
            >
              PhonePe
            </a>
            <a
              href={gpayUri}
              className="flex items-center justify-center rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors whitespace-nowrap"
            >
              Google Pay
            </a>
            <a
              href={paytmUri}
              className="flex items-center justify-center rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors whitespace-nowrap"
            >
              Paytm
            </a>
          </div>
        </div>

        <div className="border-t border-slate-100 pt-4 text-xs leading-relaxed text-slate-500">
          <div className="flex items-center gap-1.5 font-semibold text-slate-700 mb-1">
            <ShieldCheck className="h-3.5 w-3.5 text-teal-700" />
            <span>Authorized Gateway Enforcement</span>
          </div>
          Screenshots or raw UTR numbers are never accepted as proof. Final submission unlocks automatically once the Razorpay server callback confirms ₹59 payment capture.
        </div>
      </aside>
    </div>
  );
}
