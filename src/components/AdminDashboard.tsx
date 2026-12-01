import { useCallback, useEffect, useState } from 'react';
import { apiUrl } from '../lib/api';
import {
  Download,
  FileText,
  Lock,
  LogOut,
  RefreshCw,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import type {
  AdminApplicationDetail,
  AdminApplicationSummary,
  RuntimeConfigStatus,
} from '../types/application';

interface AdminDashboardProps {
  config: RuntimeConfigStatus | null;
  onConfigRefresh: () => void;
}

interface AdminMetrics {
  total: number;
  submitted: number;
  underReview: number;
  approved: number;
  paidCount: number;
  totalFeeCollectedInr: number;
}

interface PaymentLedgerRow {
  id: number;
  draft_ref: string;
  application_id: string | null;
  full_name: string | null;
  gateway: string;
  razorpay_order_id: string;
  razorpay_payment_id: string | null;
  razorpay_signature_verified: number;
  gateway_api_verified: number;
  amount_paise: number;
  currency: string;
  payment_method: string | null;
  upi_vpa: string | null;
  status: string;
  failure_reason: string | null;
  created_at: string;
  verified_at: string | null;
}

const STATUS_TABS = [
  { id: 'ALL', label: 'All' },
  { id: 'SUBMITTED', label: 'Submitted' },
  { id: 'UNDER_REVIEW', label: 'Under Review' },
  { id: 'APPROVED', label: 'Approved' },
  { id: 'DOCUMENTS_REQUESTED', label: 'Docs Requested' },
  { id: 'REJECTED', label: 'Rejected' },
  { id: 'PAYMENT_PENDING', label: 'Payment Pending' },
];

export function AdminDashboard({ config, onConfigRefresh }: AdminDashboardProps) {
  // Keep admin Bearer token exclusively in React memory (never localStorage/sessionStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  const [activeTab, setActiveTab] = useState<'applications' | 'payments'>('applications');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const [applications, setApplications] = useState<AdminApplicationSummary[]>([]);
  const [metrics, setMetrics] = useState<AdminMetrics>({
    total: 0,
    submitted: 0,
    underReview: 0,
    approved: 0,
    paidCount: 0,
    totalFeeCollectedInr: 0,
  });
  const [payments, setPayments] = useState<PaymentLedgerRow[]>([]);
  const [loadingList, setLoadingList] = useState(false);

  const [selectedDetail, setSelectedDetail] = useState<AdminApplicationDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [nextStatus, setNextStatus] = useState('UNDER_REVIEW');
  const [adminNotes, setAdminNotes] = useState('');
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const needsBootstrap =
    config && !config.admin.envPasscodeConfigured && !config.admin.adminClaimed;

  const fetchApplications = useCallback(
    async (token: string) => {
      setLoadingList(true);
      try {
        const params = new URLSearchParams();
        if (statusFilter !== 'ALL') params.set('status', statusFilter);
        if (searchQuery.trim()) params.set('q', searchQuery.trim());

        const resp = await fetch(apiUrl(`/api/admin/applications?${params.toString()}`), {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (resp.status === 401) {
          setAdminToken(null);
          return;
        }
        const data = (await resp.json()) as {
          applications?: AdminApplicationSummary[];
          metrics?: AdminMetrics;
        };
        if (data.applications) setApplications(data.applications);
        if (data.metrics) setMetrics(data.metrics);
      } finally {
        setLoadingList(false);
      }
    },
    [statusFilter, searchQuery]
  );

  const fetchPayments = useCallback(async (token: string) => {
    const resp = await fetch(apiUrl('/api/admin/payments'), {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (resp.status === 401) {
      setAdminToken(null);
      return;
    }
    const data = (await resp.json()) as { payments?: PaymentLedgerRow[] };
    if (data.payments) setPayments(data.payments);
  }, []);

  useEffect(() => {
    if (!adminToken) return;
    fetchApplications(adminToken);
    fetchPayments(adminToken);
  }, [adminToken, fetchApplications, fetchPayments]);

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (passcode.length < 8) {
      setAuthError('Choose an administrator password of at least 8 characters.');
      return;
    }
    if (passcode !== confirmPasscode) {
      setAuthError('Passwords do not match.');
      return;
    }

    setAuthLoading(true);
    try {
      const resp = await fetch(apiUrl('/api/admin/bootstrap'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: passcode }),
      });
      const data = (await resp.json()) as { token?: string; error?: string };
      if (!resp.ok || !data.token) {
        setAuthError(data.error || 'Could not complete initial admin setup.');
        return;
      }
      setAdminToken(data.token);
      setPasscode('');
      setConfirmPasscode('');
      onConfigRefresh();
    } catch {
      setAuthError('Network error during admin setup.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthLoading(true);
    try {
      const resp = await fetch(apiUrl('/api/admin/login'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: passcode }),
      });
      const data = (await resp.json()) as { token?: string; error?: string };
      if (!resp.ok || !data.token) {
        setAuthError(data.error || 'Authentication failed.');
        return;
      }
      setAdminToken(data.token);
      setPasscode('');
    } catch {
      setAuthError('Network error during sign-in.');
    } finally {
      setAuthLoading(false);
    }
  };

  const openDetail = async (draftRef: string) => {
    if (!adminToken) return;
    setLoadingDetail(true);
    setStatusMessage(null);
    try {
      const resp = await fetch(apiUrl(`/api/admin/applications/${encodeURIComponent(draftRef)}`), {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (!resp.ok) return;
      const data = (await resp.json()) as AdminApplicationDetail;
      setSelectedDetail(data);
      setNextStatus(
        data.application.applicationStatus === 'PAYMENT_PENDING'
          ? 'UNDER_REVIEW'
          : data.application.applicationStatus
      );
      setAdminNotes(data.application.adminNotes || '');
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleDownloadDocument = async (docId: number, originalName: string) => {
    if (!adminToken) return;
    const resp = await fetch(apiUrl(`/api/admin/documents/${docId}/download`), {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (!resp.ok) return;
    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = originalName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleUpdateStatus = async () => {
    if (!adminToken || !selectedDetail) return;
    setUpdatingStatus(true);
    setStatusMessage(null);
    try {
      const resp = await fetch(
        apiUrl(`/api/admin/applications/${encodeURIComponent(selectedDetail.application.draftRef)}/status`),
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({ status: nextStatus, adminNotes }),
        }
      );
      const data = (await resp.json()) as {
        updated?: boolean;
        applicationStatus?: string;
        adminNotes?: string;
        error?: string;
      };
      if (!resp.ok || !data.updated) {
        setStatusMessage(data.error || 'Could not update status.');
        return;
      }
      setStatusMessage(`Application status updated to ${data.applicationStatus}.`);
      await fetchApplications(adminToken);
      await openDetail(selectedDetail.application.draftRef);
    } finally {
      setUpdatingStatus(false);
    }
  };

  if (!adminToken) {
    return (
      <div className="mx-auto max-w-md py-6">
        <section className="rounded-xl border border-slate-200 bg-white p-8">
          <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-900 text-white">
              <Lock className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">
                {needsBootstrap ? 'Initial Admin Setup' : 'Admin Console Sign In'}
              </h2>
              <p className="text-xs text-slate-500">
                {needsBootstrap
                  ? 'Claim administrator access with a strong passcode.'
                  : 'Authorized TruScore Finance personnel only.'}
              </p>
            </div>
          </div>

          {authError && (
            <div role="alert" className="mt-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
              {authError}
            </div>
          )}

          {needsBootstrap ? (
            <form onSubmit={handleBootstrap} className="mt-6 space-y-4">
              <div>
                <label htmlFor="adminSetupPass" className="block text-sm font-medium text-slate-700">
                  Create Administrator Password
                </label>
                <input
                  id="adminSetupPass"
                  type="password"
                  minLength={8}
                  required
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                />
              </div>
              <div>
                <label htmlFor="adminSetupConfirm" className="block text-sm font-medium text-slate-700">
                  Confirm Password
                </label>
                <input
                  id="adminSetupConfirm"
                  type="password"
                  minLength={8}
                  required
                  value={confirmPasscode}
                  onChange={(e) => setConfirmPasscode(e.target.value)}
                  placeholder="Re-enter password"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                />
              </div>
              <button
                type="submit"
                disabled={authLoading}
                className="w-full rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
              >
                {authLoading ? 'Securing Admin Access...' : 'Claim Admin Access'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleLogin} className="mt-6 space-y-4">
              <div>
                <label htmlFor="adminPassInput" className="block text-sm font-medium text-slate-700">
                  Administrator Passcode
                </label>
                <input
                  id="adminPassInput"
                  type="password"
                  required
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder="Enter admin passcode"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                />
              </div>
              <button
                type="submit"
                disabled={authLoading}
                className="w-full rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {authLoading ? 'Authenticating...' : 'Sign In to Admin Console'}
              </button>
            </form>
          )}
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Admin Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900">
            TruScore Finance Admin Console
          </h2>
          <p className="text-sm text-slate-500">
            Review verified applications, encrypted KYC documents, and Razorpay ₹59 settlement records.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              fetchApplications(adminToken);
              fetchPayments(adminToken);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => {
              setAdminToken(null);
              setSelectedDetail(null);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Total Applications</p>
          <p className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">{metrics.total}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Submitted</p>
          <p className="mt-1 font-mono text-2xl font-bold text-teal-800 tabular-nums">{metrics.submitted}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Under Review</p>
          <p className="mt-1 font-mono text-2xl font-bold text-amber-700 tabular-nums">{metrics.underReview}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Approved</p>
          <p className="mt-1 font-mono text-2xl font-bold text-emerald-700 tabular-nums">{metrics.approved}</p>
        </div>
        <div className="col-span-2 md:col-span-1 rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Verified ₹59 Fees</p>
          <p className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            ₹{metrics.totalFeeCollectedInr.toLocaleString('en-IN')}
          </p>
        </div>
      </div>

      {/* Mode Switch + Filters */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 w-fit">
          <button
            type="button"
            onClick={() => setActiveTab('applications')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              activeTab === 'applications'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Applications ({applications.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('payments')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              activeTab === 'payments'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Payment Records ({payments.length})
          </button>
        </div>

        {activeTab === 'applications' && (
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search ID, name, mobile..."
                className="w-56 rounded-lg border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1">
              {STATUS_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    statusFilter === tab.id
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Applications Table */}
      {activeTab === 'applications' ? (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="px-4 py-3 font-semibold">Application / Draft ID</th>
                  <th className="px-4 py-3 font-semibold">Applicant</th>
                  <th className="px-4 py-3 font-semibold">Masked Aadhaar</th>
                  <th className="px-4 py-3 font-semibold">Verification</th>
                  <th className="px-4 py-3 font-semibold text-right">Loan Amount</th>
                  <th className="px-4 py-3 font-semibold">₹59 Fee</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold text-right">Docs</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loadingList ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                      Loading encrypted applications...
                    </td>
                  </tr>
                ) : applications.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                      No applications match your current filter.
                    </td>
                  </tr>
                ) : (
                  applications.map((app) => (
                    <tr
                      key={app.draftRef}
                      onClick={() => openDetail(app.draftRef)}
                      className="cursor-pointer transition-colors hover:bg-slate-50"
                    >
                      <td className="px-4 py-3 font-mono font-semibold text-slate-900 whitespace-nowrap">
                        {app.applicationId || app.draftRef}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{app.fullName}</div>
                        <div className="font-mono text-[11px] text-slate-500">+91 {app.mobileNumber}</div>
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-700 tabular-nums whitespace-nowrap">
                        {app.maskedAadhaar}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {app.mobileVerified ? (
                          <span className="font-medium text-emerald-700">
                            {app.verificationMethod === 'AADHAAR_OTP_AUTH'
                              ? 'Aadhaar OTP Verified'
                              : app.verificationMethod === 'DEMO_MOBILE_OTP'
                              ? 'Demo Mobile OTP (Preview)'
                              : 'Mobile Verified (SMS)'}
                          </span>
                        ) : (
                          <span className="text-red-700">Unverified</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-medium text-slate-900 tabular-nums whitespace-nowrap">
                        ₹{Number(app.loanAmount).toLocaleString('en-IN')}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`font-semibold ${
                            app.paymentStatus === 'PAID'
                              ? 'text-emerald-700'
                              : app.paymentStatus === 'FAILED'
                              ? 'text-red-700'
                              : 'text-amber-700'
                          }`}
                        >
                          {app.paymentStatus}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-800 whitespace-nowrap">
                        {app.applicationStatus}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                        {app.docCount}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* Payments Ledger Table */
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="px-4 py-3 font-semibold">Order ID</th>
                  <th className="px-4 py-3 font-semibold">Payment ID</th>
                  <th className="px-4 py-3 font-semibold">Application</th>
                  <th className="px-4 py-3 font-semibold text-right">Amount</th>
                  <th className="px-4 py-3 font-semibold">Method / UPI</th>
                  <th className="px-4 py-3 font-semibold">Gateway Verification</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payments.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                      No payment records found yet.
                    </td>
                  </tr>
                ) : (
                  payments.map((pay) => (
                    <tr key={pay.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono text-slate-800">{pay.razorpay_order_id}</td>
                      <td className="px-4 py-3 font-mono text-slate-700">
                        {pay.razorpay_payment_id || '—'}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{pay.full_name || '—'}</div>
                        <div className="font-mono text-[11px] text-slate-500">
                          {pay.application_id || pay.draft_ref}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900 tabular-nums">
                        ₹{(pay.amount_paise / 100).toFixed(2)}
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {pay.payment_method || '—'} {pay.upi_vpa ? `· ${pay.upi_vpa}` : ''}
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {pay.razorpay_signature_verified === 1 && pay.gateway_api_verified === 1
                          ? 'HMAC + API Verified'
                          : pay.failure_reason || 'Pending'}
                      </td>
                      <td className="px-4 py-3 font-semibold">
                        <span
                          className={
                            pay.status === 'PAID'
                              ? 'text-emerald-700'
                              : pay.status === 'FAILED'
                              ? 'text-red-700'
                              : 'text-amber-700'
                          }
                        >
                          {pay.status}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Application Detail Inspector Drawer */}
      {(selectedDetail || loadingDetail) && (
        <div className="fixed inset-0 z-40 flex justify-end bg-slate-900/40">
          <div className="h-full w-full max-w-2xl overflow-y-auto bg-white border-l border-slate-200 p-6 md:p-8">
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <p className="font-mono text-xs text-slate-500">
                  {selectedDetail?.application.applicationId || selectedDetail?.application.draftRef}
                </p>
                <h3 className="mt-1 font-display text-xl font-bold text-slate-900">
                  {loadingDetail ? 'Decrypting record...' : selectedDetail?.application.fullName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDetail(null)}
                className="rounded-lg border border-slate-200 p-2 text-slate-500 hover:bg-slate-50 hover:text-slate-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {selectedDetail && (
              <div className="mt-6 space-y-6 text-sm">
                {selectedDetail.decryptionWarning && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                    {selectedDetail.decryptionWarning}
                  </div>
                )}

                {/* Applicant & Verification Summary */}
                <div className="grid grid-cols-2 gap-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs">
                  <div>
                    <span className="text-slate-500">Masked Aadhaar</span>
                    <p className="mt-0.5 font-mono font-semibold text-slate-900">
                      {selectedDetail.application.maskedAadhaar}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">Mobile Verification</span>
                    <p className="mt-0.5 font-semibold text-emerald-700">
                      +91 {selectedDetail.application.mobileNumber} ·{' '}
                      {selectedDetail.application.verificationMethod === 'AADHAAR_OTP_AUTH'
                        ? 'Aadhaar OTP'
                        : selectedDetail.application.verificationMethod === 'DEMO_MOBILE_OTP'
                        ? 'Demo Mobile OTP (Preview)'
                        : 'Mobile SMS OTP'}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">PAN Details</span>
                    <p className="mt-0.5 font-mono font-semibold text-slate-900">
                      {selectedDetail.application.panNumber || 'Not Provided'}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">Date of Birth / Email</span>
                    <p className="mt-0.5 text-slate-900">
                      {selectedDetail.application.dob} · {selectedDetail.application.email}
                    </p>
                  </div>
                </div>

                {/* Address, Employment, Loan */}
                <div className="space-y-3 border-t border-slate-100 pt-4">
                  <h4 className="font-semibold text-slate-900">KYC &amp; Loan Profile</h4>
                  <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs">
                    <div>
                      <dt className="text-slate-500">Address</dt>
                      <dd className="text-slate-900">
                        {[
                          selectedDetail.application.address.addressLine,
                          selectedDetail.application.address.city,
                          selectedDetail.application.address.state,
                          selectedDetail.application.address.pinCode,
                        ]
                          .filter(Boolean)
                          .join(', ') || 'Encrypted / Unavailable'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Education</dt>
                      <dd className="text-slate-900">{selectedDetail.application.education}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Employment</dt>
                      <dd className="text-slate-900">
                        {selectedDetail.application.employmentType} — {selectedDetail.application.employerName} ({selectedDetail.application.designation}, {selectedDetail.application.experienceYears} yrs)
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Monthly Income</dt>
                      <dd className="font-mono font-semibold text-slate-900 tabular-nums">
                        ₹{Number(selectedDetail.application.monthlyIncome).toLocaleString('en-IN')}
                      </dd>
                    </div>
                    <div className="sm:col-span-2">
                      <dt className="text-slate-500">Loan Requirements</dt>
                      <dd className="font-mono font-semibold text-slate-900 tabular-nums">
                        ₹{Number(selectedDetail.application.loanAmount).toLocaleString('en-IN')} ·{' '}
                        {selectedDetail.application.loanTenureMonths} months ·{' '}
                        {selectedDetail.application.loanPurpose}
                      </dd>
                    </div>
                  </dl>
                </div>

                {/* Encrypted Documents */}
                <div className="space-y-3 border-t border-slate-100 pt-4">
                  <h4 className="font-semibold text-slate-900">Uploaded KYC Documents (AES-256 Encrypted)</h4>
                  <div className="space-y-2">
                    {selectedDetail.documents.map((doc) => (
                      <div
                        key={doc.id}
                        className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3.5 py-2.5 text-xs"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <FileText className="h-4 w-4 shrink-0 text-teal-700" />
                          <div className="min-w-0">
                            <p className="font-medium text-slate-900 capitalize">
                              {doc.doc_type.replace('_', ' ')}
                            </p>
                            <p className="truncate font-mono text-[11px] text-slate-500">
                              {doc.original_name} ({Math.max(1, Math.round(doc.file_size / 1024))} KB)
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDownloadDocument(doc.id, doc.original_name)}
                          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                        >
                          <Download className="h-3.5 w-3.5" />
                          Decrypt &amp; Download
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Payment Records */}
                <div className="space-y-3 border-t border-slate-100 pt-4">
                  <h4 className="font-semibold text-slate-900">Payment Verification Records</h4>
                  {selectedDetail.payments.length === 0 ? (
                    <p className="text-xs text-slate-500">No payment orders created yet.</p>
                  ) : (
                    <div className="space-y-2">
                      {selectedDetail.payments.map((pay) => (
                        <div
                          key={pay.id}
                          className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs space-y-1"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-mono font-semibold text-slate-900">
                              {pay.razorpay_order_id}
                            </span>
                            <span
                              className={`font-bold ${
                                pay.status === 'PAID' ? 'text-emerald-700' : 'text-amber-700'
                              }`}
                            >
                              {pay.status} · ₹{(pay.amount_paise / 100).toFixed(2)}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-3 text-slate-600 font-mono">
                            <span>Payment ID: {pay.razorpay_payment_id || '—'}</span>
                            <span>
                              Verified: {pay.razorpay_signature_verified && pay.gateway_api_verified ? 'Yes (HMAC + API)' : 'No'}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Admin Decision & Status Update */}
                <div className="space-y-3 border-t border-slate-100 pt-4">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-teal-700" />
                    <h4 className="font-semibold text-slate-900">Update Application Status</h4>
                  </div>

                  {statusMessage && (
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                      {statusMessage}
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label htmlFor="adminStatusSelect" className="block text-xs font-medium text-slate-600">
                        Decision Status
                      </label>
                      <select
                        id="adminStatusSelect"
                        value={nextStatus}
                        onChange={(e) => setNextStatus(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                      >
                        <option value="SUBMITTED">SUBMITTED</option>
                        <option value="UNDER_REVIEW">UNDER_REVIEW</option>
                        <option value="DOCUMENTS_REQUESTED">DOCUMENTS_REQUESTED</option>
                        <option value="APPROVED">APPROVED</option>
                        <option value="REJECTED">REJECTED</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="adminNotesInput" className="block text-xs font-medium text-slate-600">
                      Reviewer Notes
                    </label>
                    <textarea
                      id="adminNotesInput"
                      rows={2}
                      value={adminNotes}
                      onChange={(e) => setAdminNotes(e.target.value)}
                      placeholder="Internal underwriting remarks..."
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                    />
                  </div>

                  <button
                    type="button"
                    disabled={updatingStatus}
                    onClick={handleUpdateStatus}
                    className="rounded-lg bg-teal-700 px-5 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                  >
                    {updatingStatus ? 'Saving Decision...' : 'Save Application Decision'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
