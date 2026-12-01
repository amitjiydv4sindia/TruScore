import { useState } from 'react';
import { Check, CheckCircle2, Copy, Printer } from 'lucide-react';
import type { FinalSubmissionReceipt } from '../types/application';

interface SuccessStepProps {
  receipt: FinalSubmissionReceipt;
  onTrackApplication: (applicationId: string) => void;
  onStartNew: () => void;
}

export function SuccessStep({ receipt, onTrackApplication, onStartNew }: SuccessStepProps) {
  const [copied, setCopied] = useState(false);

  const formattedDate = new Date(receipt.submittedAt).toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  const handleCopyId = async () => {
    try {
      await navigator.clipboard.writeText(receipt.applicationId);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl">
      <section className="rounded-xl border border-slate-200 bg-white p-8 md:p-10">
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-6">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <div>
              <p className="text-xs font-medium text-emerald-700">
                Application Confirmed &amp; Payment Verified
              </p>
              <h2 className="mt-1 font-display text-2xl font-bold text-slate-900">
                Thank you, {receipt.applicantName}
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Your TruScore Finance application and verified ₹59 platform fee transaction have been recorded securely.
              </p>
            </div>
          </div>
          <img
            src="/assets/aistudio/truscore_b9fe4fa0.jpeg"
            alt="TruScore Finance Logo"
            referrerPolicy="no-referrer"
            className="hidden sm:block h-14 w-14 rounded-lg object-contain border border-slate-200 bg-white shrink-0"
          />
        </div>

        <dl className="mt-6 divide-y divide-slate-100 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 py-3.5">
            <dt className="text-slate-500">Application ID</dt>
            <dd className="flex items-center gap-2">
              <span className="font-mono text-base font-bold text-slate-900 tabular-nums">
                {receipt.applicationId}
              </span>
              <button
                type="button"
                onClick={handleCopyId}
                className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                {copied ? <Check className="h-3 w-3 text-emerald-700" /> : <Copy className="h-3 w-3" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </dd>
          </div>

          <div className="flex items-center justify-between gap-2 py-3.5">
            <dt className="text-slate-500">Applicant Name</dt>
            <dd className="font-semibold text-slate-900">{receipt.applicantName}</dd>
          </div>

          <div className="flex items-center justify-between gap-2 py-3.5">
            <dt className="text-slate-500">Submission Date</dt>
            <dd className="font-mono text-slate-800 tabular-nums">{formattedDate}</dd>
          </div>

          <div className="flex items-center justify-between gap-2 py-3.5">
            <dt className="text-slate-500">₹59 Payment Status</dt>
            <dd className="font-semibold text-emerald-700">
              Paid (₹{receipt.amountInr}) · Server Verified
            </dd>
          </div>

          <div className="flex items-center justify-between gap-2 py-3.5">
            <dt className="text-slate-500">Gateway Transaction ID</dt>
            <dd className="font-mono text-xs text-slate-700">{receipt.razorpayPaymentId}</dd>
          </div>

          <div className="flex items-center justify-between gap-2 py-3.5">
            <dt className="text-slate-500">Verification Method</dt>
            <dd className="text-slate-800">
              {receipt.verificationMethod === 'AADHAAR_OTP_AUTH'
                ? 'Authorized Aadhaar OTP'
                : receipt.verificationMethod === 'DEMO_MOBILE_OTP'
                ? 'Demo Mobile OTP (Preview Only)'
                : 'Mobile Verified (SMS OTP)'}
            </dd>
          </div>

          <div className="flex items-center justify-between gap-2 py-3.5">
            <dt className="text-slate-500">Application Status</dt>
            <dd className="font-semibold text-teal-800">{receipt.applicationStatus}</dd>
          </div>
        </dl>

        <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-6 print:hidden">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <Printer className="h-4 w-4" />
              Print Receipt
            </button>
            <button
              type="button"
              onClick={() => onTrackApplication(receipt.applicationId)}
              className="rounded-lg border border-teal-700 px-4 py-2.5 text-sm font-semibold text-teal-800 hover:bg-teal-50"
            >
              Track Application Status
            </button>
          </div>

          <button
            type="button"
            onClick={onStartNew}
            className="rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
          >
            Start Another Application
          </button>
        </div>
      </section>
    </div>
  );
}
