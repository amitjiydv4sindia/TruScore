import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { apiUrl } from '../lib/api';

interface TrackedApplication {
  applicationId: string;
  applicantName: string;
  verificationMethod: string;
  loanAmount: number;
  loanTenureMonths: number;
  paymentStatus: string;
  applicationStatus: string;
  submittedAt: string;
  updatedAt: string;
}

interface TrackApplicationViewProps {
  initialId?: string;
}

export function TrackApplicationView({ initialId = '' }: TrackApplicationViewProps) {
  const [queryId, setQueryId] = useState(initialId);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<TrackedApplication | null>(null);

  const performLookup = async (idToFetch: string) => {
    const clean = idToFetch.trim().toUpperCase();
    if (!clean) return;
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const resp = await fetch(apiUrl(`/api/applications/track/${encodeURIComponent(clean)}`));
      const data = (await resp.json()) as TrackedApplication & { error?: string };
      if (!resp.ok) {
        setError(data.error || 'Application not found.');
        return;
      }
      setResult(data);
    } catch {
      setError('Unable to reach server to look up application status.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialId) {
      setQueryId(initialId);
      performLookup(initialId);
    }
  }, [initialId]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    performLookup(queryId);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <section className="rounded-xl border border-slate-200 bg-white p-6 md:p-8">
        <h2 className="font-display text-2xl font-bold text-slate-900">
          Track Application Status
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Enter your TruScore Finance Application ID to check verification, ₹59 payment status, and underwriting stage. Sensitive KYC fields remain private.
        </p>

        <form onSubmit={handleSubmit} className="mt-6 flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={queryId}
              onChange={(e) => setQueryId(e.target.value.toUpperCase())}
              placeholder="e.g., TSF-2026-A1B2C3"
              className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-10 pr-4 font-mono text-sm uppercase text-slate-900 placeholder:normal-case placeholder:font-sans placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
            />
          </div>
          <button
            type="submit"
            disabled={loading || !queryId.trim()}
            className="rounded-lg bg-teal-700 px-6 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {loading ? 'Checking...' : 'Check Status'}
          </button>
        </form>

        {error && (
          <div role="alert" className="mt-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {error}
          </div>
        )}
      </section>

      {result && (
        <section className="rounded-xl border border-slate-200 bg-white p-6 md:p-8">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <p className="text-xs text-slate-500">Application ID</p>
              <p className="font-mono text-lg font-bold text-slate-900 tabular-nums">
                {result.applicationId}
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs text-slate-500">Current Stage</p>
              <p className="text-sm font-bold text-teal-800">{result.applicationStatus}</p>
            </div>
          </div>

          <dl className="mt-4 divide-y divide-slate-100 text-sm">
            <div className="flex justify-between py-3">
              <dt className="text-slate-500">Applicant Name</dt>
              <dd className="font-semibold text-slate-900">{result.applicantName}</dd>
            </div>
            <div className="flex justify-between py-3">
              <dt className="text-slate-500">Loan Request</dt>
              <dd className="font-mono font-semibold text-slate-900 tabular-nums">
                ₹{Number(result.loanAmount).toLocaleString('en-IN')} · {result.loanTenureMonths} months
              </dd>
            </div>
            <div className="flex justify-between py-3">
              <dt className="text-slate-500">Verification Status</dt>
              <dd className="text-slate-800">
                {result.verificationMethod === 'AADHAAR_OTP_AUTH'
                  ? 'Authorized Aadhaar OTP Verified'
                  : result.verificationMethod === 'DEMO_MOBILE_OTP'
                  ? 'Demo Mobile OTP Verified (Preview)'
                  : 'Mobile Verified (SMS OTP)'}
              </dd>
            </div>
            <div className="flex justify-between py-3">
              <dt className="text-slate-500">₹59 Platform Fee</dt>
              <dd className="font-semibold text-emerald-700">{result.paymentStatus}</dd>
            </div>
            <div className="flex justify-between py-3">
              <dt className="text-slate-500">Submitted On</dt>
              <dd className="font-mono text-slate-700 tabular-nums">
                {new Date(result.submittedAt).toLocaleString('en-IN', {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                })}
              </dd>
            </div>
          </dl>
        </section>
      )}
    </div>
  );
}
