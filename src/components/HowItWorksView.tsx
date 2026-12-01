import { CreditCard, FileText, Lock, ShieldCheck, Smartphone } from 'lucide-react';

interface HowItWorksViewProps {
  onStartApplication: () => void;
}

export function HowItWorksView({ onStartApplication }: HowItWorksViewProps) {
  const steps = [
    {
      index: '01.',
      title: 'Applicant Profile & Encrypted KYC Uploads',
      description:
        'Provide personal, educational, employment, income, loan requirement, and PAN details along with required KYC document scans. Aadhaar digits are masked in the UI and encrypted with AES-256-GCM before storage.',
      icon: FileText,
    },
    {
      index: '02.',
      title: 'Compliant Mobile OTP Verification',
      description:
        'Verify your Aadhaar-linked mobile number through a real SMS or authorized Aadhaar OTP gateway. OTP codes are never persisted to the database, and verification status is transparently labeled.',
      icon: Smartphone,
    },
    {
      index: '03.',
      title: '₹59 One-Time Platform Fee via Razorpay UPI',
      description:
        'Review the ₹59 platform fee summary and pay securely using Razorpay Checkout, UPI QR, or PhonePe / Google Pay / Paytm (9241287617-e253@ybl). Every payment is verified server-side against Razorpay APIs.',
      icon: CreditCard,
    },
    {
      index: '04.',
      title: 'Final Confirmation & Underwriting Queue',
      description:
        'Confirm your verified application to generate a unique Application ID (TSF-YYYY-XXXXXX). Authorized TruScore Finance administrators review documents, payment ledger, and status updates in real time.',
      icon: ShieldCheck,
    },
  ];

  return (
    <div className="space-y-8">
      <section className="rounded-xl border border-slate-200 bg-white p-8 md:p-10">
        <div className="max-w-3xl">
          <h2 className="font-display text-2xl md:text-3xl font-bold text-slate-900 text-balance">
            How TruScore Finance Application &amp; Verification Works
          </h2>
          <p className="mt-3 text-base text-slate-600 leading-relaxed">
            Built for strict financial compliance: genuine server-side OTP verification, end-to-end encrypted document storage, and server-verified ₹59 Razorpay platform fee processing with duplicate payment protection.
          </p>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2">
          {steps.map((step) => {
            const Icon = step.icon;
            return (
              <div key={step.index} className="rounded-xl border border-slate-200 bg-slate-50/50 p-6">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-sm font-semibold text-teal-800">{step.index}</span>
                  <Icon className="h-5 w-5 text-slate-500" />
                </div>
                <h3 className="mt-3 font-display text-lg font-semibold text-slate-900">
                  {step.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{step.description}</p>
              </div>
            );
          })}
        </div>

        <div className="mt-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-t border-slate-100 pt-6">
          <div className="flex items-center gap-2 text-sm text-slate-600">
            <Lock className="h-4 w-4 text-teal-700 shrink-0" />
            <span>Zero simulation policy: all OTP and Razorpay checks run against live server endpoints.</span>
          </div>
          <button
            type="button"
            onClick={onStartApplication}
            className="rounded-lg bg-teal-700 px-6 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 whitespace-nowrap shrink-0"
          >
            Start Application
          </button>
        </div>
      </section>
    </div>
  );
}
