import { useEffect, useState } from 'react';
import { apiUrl } from '../lib/api';
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  FileCheck,
  Lock,
  MapPin,
  RefreshCw,
  Upload,
} from 'lucide-react';
import type { ApplicantFormData, OtpVerificationState, UploadedDocsState } from '../types/application';
import type { DetectedLocationInfo } from './QuickStartStep';

interface ApplicantFormStepProps {
  formData: ApplicantFormData;
  onChange: (next: ApplicantFormData) => void;
  docs: UploadedDocsState;
  onDocChange: (key: keyof UploadedDocsState, file: File | null) => void;
  otpState: OtpVerificationState;
  onLocationDetected: (loc: DetectedLocationInfo) => void;
  onBackToStart: () => void;
  onSubmitApplication: () => void;
  submittingApplication: boolean;
  validationError: string | null;
}

const EDUCATION_OPTIONS = [
  'High School (10th)',
  'Higher Secondary (12th)',
  'Diploma / Vocational',
  "Bachelor's Degree",
  "Master's Degree",
  'Doctorate / Professional',
];

const EMPLOYMENT_OPTIONS = [
  'Salaried (Private Sector)',
  'Salaried (Government / PSU)',
  'Self-Employed Professional',
  'Business Owner',
  'Freelancer / Consultant',
];

const LOAN_PURPOSE_OPTIONS = [
  'Personal Credit Line',
  'Business Working Capital',
  'Home Renovation',
  'Medical Expense',
  'Education Financing',
  'Debt Consolidation',
];

const INDIAN_STATES = [
  'Andhra Pradesh',
  'Assam',
  'Bihar',
  'Chhattisgarh',
  'Delhi NCR',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Madhya Pradesh',
  'Maharashtra',
  'Odisha',
  'Punjab',
  'Rajasthan',
  'Tamil Nadu',
  'Telangana',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
];

const CITY_SUGGESTIONS: Array<{ city: string; state: string; pin: string }> = [
  { city: 'Bengaluru', state: 'Karnataka', pin: '560001' },
  { city: 'Mumbai', state: 'Maharashtra', pin: '400001' },
  { city: 'New Delhi', state: 'Delhi NCR', pin: '110001' },
  { city: 'Hyderabad', state: 'Telangana', pin: '500001' },
  { city: 'Pune', state: 'Maharashtra', pin: '411001' },
  { city: 'Jaipur', state: 'Rajasthan', pin: '302001' },
  { city: 'Lucknow', state: 'Uttar Pradesh', pin: '226001' },
  { city: 'Patna', state: 'Bihar', pin: '800001' },
];

const EMAIL_DOMAINS = ['gmail.com', 'yahoo.com', 'outlook.com', 'icloud.com'];
const EMPLOYER_SUGGESTIONS = [
  'Self-Employed / Own Business',
  'TCS',
  'Infosys',
  'Wipro',
  'HDFC Bank',
  'Government Department',
];
const DESIGNATION_SUGGESTIONS = [
  'Business Proprietor',
  'Software Engineer',
  'Sales Executive',
  'Accountant',
  'Operations Manager',
  'Supervisor',
];
const EXPERIENCE_CHIPS = ['1', '2', '3', '5', '8', '10'];
const INCOME_CHIPS = [
  { label: '₹20,000', val: '20000' },
  { label: '₹35,000', val: '35000' },
  { label: '₹50,000', val: '50000' },
  { label: '₹75,000', val: '75000' },
  { label: '₹1,00,000', val: '100000' },
];
const LOAN_AMOUNT_CHIPS = [
  { label: '₹20,000', val: '20000' },
  { label: '₹50,000', val: '50000' },
  { label: '₹1,00,000', val: '100000' },
  { label: '₹2,50,000', val: '250000' },
  { label: '₹5,00,000', val: '500000' },
];
const DOB_PRESETS = [
  { label: '1990', val: '1990-06-15' },
  { label: '1995', val: '1995-06-15' },
  { label: '1998', val: '1998-06-15' },
  { label: '2000', val: '2000-06-15' },
  { label: '2003', val: '2003-06-15' },
];

function formatMaskedAadhaarDisplay(digits: string): string {
  const clean = digits.replace(/\D/g, '');
  if (!clean) return '';
  if (clean.length <= 4) return clean;
  if (clean.length <= 8) return `XXXX ${clean.slice(4)}`;
  return `XXXX XXXX ${clean.slice(8, 12)}`;
}

function getAgeYears(dobStr: string): number | null {
  if (!dobStr) return null;
  const dob = new Date(dobStr);
  if (Number.isNaN(dob.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - dob.getFullYear();
  const m = today.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) age--;
  return age;
}

export function ApplicantFormStep({
  formData,
  onChange,
  docs,
  onDocChange,
  otpState,
  onLocationDetected,
  onBackToStart,
  onSubmitApplication,
  submittingApplication,
  validationError,
}: ApplicantFormStepProps) {
  const [showAadhaar, setShowAadhaar] = useState(false);
  const [aadhaarFocused, setAadhaarFocused] = useState(false);
  const [photoThumbUrl, setPhotoThumbUrl] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [locMsg, setLocMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!docs.applicant_photo) {
      setPhotoThumbUrl(null);
      return;
    }
    const url = URL.createObjectURL(docs.applicant_photo);
    setPhotoThumbUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [docs.applicant_photo]);

  const updateField = <K extends keyof ApplicantFormData>(key: K, value: ApplicantFormData[K]) => {
    onChange({ ...formData, [key]: value });
  };

  const aadhaarDisplayValue =
    showAadhaar || aadhaarFocused
      ? formData.aadhaarNumber
      : formatMaskedAadhaarDisplay(formData.aadhaarNumber);

  const isMobileVerified =
    otpState.verified && otpState.verifiedMobile === formData.mobileNumber;

  const emailLocalPart = formData.email.split('@')[0]?.trim() || '';
  const showEmailSuggestions = !formData.email.includes('@') || formData.email.endsWith('@');
  const calculatedAge = getAgeYears(formData.dob);

  const matchedCityPin = CITY_SUGGESTIONS.find(
    (c) => c.city.toLowerCase() === formData.city.trim().toLowerCase()
  );

  const handleDetectAddressLocation = () => {
    setLocMsg(null);
    if (!navigator.geolocation) {
      setLocMsg('Geolocation not supported on this device.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const resp = await fetch(
            apiUrl(`/api/location/reverse?lat=${encodeURIComponent(pos.coords.latitude)}&lon=${encodeURIComponent(pos.coords.longitude)}`)
          );
          const data = (await resp.json()) as DetectedLocationInfo;
          onLocationDetected({
            lat: data.lat ?? pos.coords.latitude,
            lon: data.lon ?? pos.coords.longitude,
            addressLine: data.addressLine || '',
            city: data.city || '',
            state: data.state || '',
            pinCode: data.pinCode || '',
            displayName: data.displayName || '',
          });
          setLocMsg('Address fields updated from current location.');
        } catch {
          setLocMsg('Location coordinates captured; enter street details manually if needed.');
        } finally {
          setLocating(false);
        }
      },
      () => {
        setLocating(false);
        setLocMsg('Location access denied.');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const completedChecklist = [
    { label: 'Verified Mobile, Name & Photo', done: Boolean(isMobileVerified && formData.fullName.trim() && docs.applicant_photo) },
    { label: 'Aadhaar (12 digits), Email & DOB', done: Boolean(formData.aadhaarNumber.length === 12 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(formData.email) && formData.dob) },
    { label: 'Full Residential Address & PIN', done: Boolean(formData.addressLine.trim() && formData.city.trim() && formData.state && /^\d{6}$/.test(formData.pinCode)) },
    { label: 'Education, Employment & Income', done: Boolean(formData.education && formData.employmentType && formData.employerName.trim() && Number(formData.monthlyIncome) > 0) },
    { label: 'Loan Requirements & PAN Details', done: Boolean(formData.loanPurpose && Number(formData.loanAmount) >= 10000 && (!formData.panRequired || /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(formData.panNumber))) },
    { label: 'Required KYC Document Uploads', done: Boolean(docs.aadhaar_card && docs.income_proof && docs.applicant_photo && (!formData.panRequired || docs.pan_card)) },
  ];

  const allCompleted = completedChecklist.every((item) => item.done);

  const docSlots: Array<{
    key: keyof UploadedDocsState;
    title: string;
    hint: string;
    required: boolean;
  }> = [
    {
      key: 'aadhaar_card',
      title: 'Aadhaar Card Copy (Masked / e-Aadhaar)',
      hint: 'PDF, JPG, or PNG up to 5 MB. Encrypted before storage.',
      required: true,
    },
    {
      key: 'pan_card',
      title: 'PAN Card Copy',
      hint: 'Clear scan or photo of PAN card (PDF, JPG, PNG up to 5 MB).',
      required: formData.panRequired,
    },
    {
      key: 'income_proof',
      title: 'Latest Income Proof / Bank Statement',
      hint: 'Last 3 months salary slip, ITR, or bank statement (up to 5 MB).',
      required: true,
    },
    {
      key: 'applicant_photo',
      title: 'Applicant Passport-Size Photograph',
      hint: 'Already uploaded in Step 1 — replace here if needed.',
      required: true,
    },
  ];

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-start">
      <div className="lg:col-span-8 space-y-8">
        {validationError && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-800"
          >
            {validationError}
          </div>
        )}

        {/* Verified Step 1 Identity Strip */}
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-emerald-200 bg-emerald-50/70 p-5">
          <div className="flex items-center gap-4">
            {photoThumbUrl && (
              <img
                src={photoThumbUrl}
                alt="Applicant photo"
                className="h-14 w-14 rounded-lg object-cover border border-emerald-300 shrink-0"
              />
            )}
            <div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
                <span className="text-xs font-semibold text-emerald-800">
                  {otpState.verificationMethod === 'AADHAAR_OTP_AUTH'
                    ? 'Authorized Aadhaar OTP Verified'
                    : otpState.verificationMethod === 'DEMO_MOBILE_OTP'
                    ? 'Demo Mobile OTP Verified (Preview)'
                    : 'Mobile Number Verified (SMS OTP)'}
                </span>
              </div>
              <p className="mt-0.5 font-display text-base font-bold text-slate-900">
                {formData.fullName}
              </p>
              <p className="font-mono text-xs text-slate-600 tabular-nums">
                +91 {formData.mobileNumber}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onBackToStart}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Change Name / Mobile / Photo
          </button>
        </section>

        {/* Section 1: Aadhaar, Email & DOB */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 md:p-8">
          <div className="mb-6 border-b border-slate-100 pb-4">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              01. Aadhaar &amp; Personal Details
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Tap any suggestion below a box for faster entry. Aadhaar is masked in the UI and encrypted with AES-256-GCM.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <div>
              <label htmlFor="fullNameRead" className="block text-sm font-medium text-slate-700">
                Full Name (as per Aadhaar) *
              </label>
              <input
                id="fullNameRead"
                name="name"
                type="text"
                autoComplete="name"
                required
                value={formData.fullName}
                onChange={(e) => updateField('fullName', e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
              />
              <p className="mt-1 text-xs text-slate-500">
                Match exact spelling on Aadhaar &amp; PAN card.
              </p>
            </div>

            <div>
              <label htmlFor="dob" className="block text-sm font-medium text-slate-700">
                Date of Birth *
              </label>
              <input
                id="dob"
                name="bday"
                type="date"
                autoComplete="bday"
                required
                value={formData.dob}
                onChange={(e) => updateField('dob', e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 tabular-nums focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
              />
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
                <span className="text-slate-500">
                  {calculatedAge !== null ? `Age: ${calculatedAge} yrs (18+ required)` : 'Quick birth year:'}
                </span>
                {DOB_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => updateField('dob', preset.val)}
                    className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] text-slate-700 hover:bg-slate-100"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="aadhaarNumber" className="block text-sm font-medium text-slate-700">
                Aadhaar Number (12 digits) *
              </label>
              <div className="relative mt-1.5">
                <input
                  id="aadhaarNumber"
                  type="text"
                  inputMode="numeric"
                  maxLength={14}
                  required
                  value={aadhaarDisplayValue}
                  onFocus={() => setAadhaarFocused(true)}
                  onBlur={() => setAadhaarFocused(false)}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, '').slice(0, 12);
                    updateField('aadhaarNumber', digits);
                  }}
                  placeholder="12-digit Aadhaar number"
                  className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-3.5 pr-10 font-mono text-sm text-slate-900 tabular-nums placeholder:font-sans placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                />
                <button
                  type="button"
                  onClick={() => setShowAadhaar((prev) => !prev)}
                  aria-label={showAadhaar ? 'Mask Aadhaar number' : 'Show Aadhaar number'}
                  className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-500 hover:text-slate-800"
                >
                  {showAadhaar ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {formData.aadhaarNumber.length}/12 digits · Masked as XXXX XXXX {formData.aadhaarNumber.slice(-4) || '1234'}
              </p>
            </div>

            <div>
              <label htmlFor="email" className="block text-sm font-medium text-slate-700">
                Email Address *
              </label>
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                required
                value={formData.email}
                onChange={(e) => updateField('email', e.target.value)}
                placeholder="applicant@gmail.com"
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
              />
              {showEmailSuggestions && (
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="text-slate-500">Quick domain:</span>
                  {EMAIL_DOMAINS.map((domain) => (
                    <button
                      key={domain}
                      type="button"
                      onClick={() => {
                        const base = emailLocalPart || 'name';
                        updateField('email', `${base}@${domain}`);
                      }}
                      className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                    >
                      @{domain}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Section 2: Full Residential Address */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 md:p-8">
          <div className="mb-6 flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-900">
                02. Full Residential Address
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Use current location or quick city suggestions to auto-fill address fields.
              </p>
            </div>
            <button
              type="button"
              disabled={locating}
              onClick={handleDetectAddressLocation}
              className="inline-flex items-center gap-1.5 rounded-lg border border-teal-700/30 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-100 disabled:opacity-60 whitespace-nowrap"
            >
              {locating ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <MapPin className="h-3.5 w-3.5" />}
              {locating ? 'Detecting...' : 'Auto-Fill Current Location'}
            </button>
          </div>

          {locMsg && (
            <p className="mb-4 text-xs text-teal-800 bg-teal-50 border border-teal-200 rounded-lg px-3 py-2">
              {locMsg}
            </p>
          )}

          <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
            <div className="md:col-span-3">
              <label htmlFor="addressLine" className="block text-sm font-medium text-slate-700">
                Street, Flat / House No., Locality *
              </label>
              <textarea
                id="addressLine"
                name="street-address"
                autoComplete="street-address"
                rows={2}
                required
                value={formData.addressLine}
                onChange={(e) => updateField('addressLine', e.target.value)}
                placeholder="House/Flat No., Building, Street, Landmark"
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
              />
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
                <span className="text-slate-500">Insert prefix:</span>
                {['House No. ', 'Flat No. ', 'Sector ', 'Near '].map((prefix) => (
                  <button
                    key={prefix}
                    type="button"
                    onClick={() => updateField('addressLine', `${formData.addressLine}${formData.addressLine ? ', ' : ''}${prefix}`)}
                    className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-700 hover:bg-slate-100"
                  >
                    + {prefix.trim()}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="city" className="block text-sm font-medium text-slate-700">
                City / District *
              </label>
              <input
                id="city"
                name="address-level2"
                autoComplete="address-level2"
                list="city-suggestions-list"
                type="text"
                required
                value={formData.city}
                onChange={(e) => {
                  const val = e.target.value;
                  const match = CITY_SUGGESTIONS.find((c) => c.city.toLowerCase() === val.toLowerCase());
                  if (match) {
                    onChange({
                      ...formData,
                      city: match.city,
                      state: formData.state || match.state,
                      pinCode: formData.pinCode || match.pin,
                    });
                  } else {
                    updateField('city', val);
                  }
                }}
                placeholder="e.g., Bengaluru"
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
              />
              <datalist id="city-suggestions-list">
                {CITY_SUGGESTIONS.map((c) => (
                  <option key={c.city} value={c.city} />
                ))}
              </datalist>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {CITY_SUGGESTIONS.slice(0, 4).map((c) => (
                  <button
                    key={c.city}
                    type="button"
                    onClick={() =>
                      onChange({
                        ...formData,
                        city: c.city,
                        state: c.state,
                        pinCode: formData.pinCode || c.pin,
                      })
                    }
                    className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-700 hover:bg-slate-100"
                  >
                    {c.city}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="state" className="block text-sm font-medium text-slate-700">
                State / UT *
              </label>
              <select
                id="state"
                name="address-level1"
                autoComplete="address-level1"
                required
                value={formData.state}
                onChange={(e) => updateField('state', e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
              >
                <option value="">Select state</option>
                {INDIAN_STATES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="pinCode" className="block text-sm font-medium text-slate-700">
                PIN Code *
              </label>
              <input
                id="pinCode"
                name="postal-code"
                autoComplete="postal-code"
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                value={formData.pinCode}
                onChange={(e) => updateField('pinCode', e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="6-digit PIN"
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900 tabular-nums placeholder:font-sans focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
              />
              <div className="mt-1.5 flex items-center gap-2 text-xs text-slate-500">
                <span>{formData.pinCode.length}/6 digits</span>
                {matchedCityPin && formData.pinCode !== matchedCityPin.pin && (
                  <button
                    type="button"
                    onClick={() => updateField('pinCode', matchedCityPin.pin)}
                    className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] text-slate-700 hover:bg-slate-100"
                  >
                    Use {matchedCityPin.pin}
                  </button>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Section 3: Education, Employment & Financial Profile */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 md:p-8">
          <div className="mb-6 border-b border-slate-100 pb-4">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              03. Education, Employment &amp; Loan Requirements
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Quick-pick suggestions help complete your underwriting details rapidly.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <div>
              <label htmlFor="education" className="block text-sm font-medium text-slate-700">
                Educational Qualification *
              </label>
              <select
                id="education"
                required
                value={formData.education}
                onChange={(e) => updateField('education', e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
              >
                <option value="">Select qualification</option>
                {EDUCATION_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {["Higher Secondary (12th)", "Bachelor's Degree", "Master's Degree"].map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => updateField('education', opt)}
                    className={`rounded border px-2 py-0.5 text-[11px] ${
                      formData.education === opt
                        ? 'border-teal-700 bg-teal-50 text-teal-800 font-medium'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="employmentType" className="block text-sm font-medium text-slate-700">
                Employment Type *
              </label>
              <select
                id="employmentType"
                required
                value={formData.employmentType}
                onChange={(e) => updateField('employmentType', e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
              >
                <option value="">Select employment type</option>
                {EMPLOYMENT_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {['Salaried (Private Sector)', 'Business Owner', 'Self-Employed Professional'].map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => updateField('employmentType', opt)}
                    className={`rounded border px-2 py-0.5 text-[11px] ${
                      formData.employmentType === opt
                        ? 'border-teal-700 bg-teal-50 text-teal-800 font-medium'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {opt.replace(' (Private Sector)', '').replace(' Professional', '')}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="employerName" className="block text-sm font-medium text-slate-700">
                Employer / Business Name *
              </label>
              <input
                id="employerName"
                name="organization"
                autoComplete="organization"
                list="employer-suggestions-list"
                type="text"
                required
                value={formData.employerName}
                onChange={(e) => updateField('employerName', e.target.value)}
                placeholder="Company or registered firm name"
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
              />
              <datalist id="employer-suggestions-list">
                {EMPLOYER_SUGGESTIONS.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {EMPLOYER_SUGGESTIONS.slice(0, 4).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => updateField('employerName', s)}
                    className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-700 hover:bg-slate-100"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="designation" className="block text-sm font-medium text-slate-700">
                Designation / Role *
              </label>
              <input
                id="designation"
                name="organization-title"
                autoComplete="organization-title"
                list="designation-suggestions-list"
                type="text"
                required
                value={formData.designation}
                onChange={(e) => updateField('designation', e.target.value)}
                placeholder="e.g., Senior Analyst"
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
              />
              <datalist id="designation-suggestions-list">
                {DESIGNATION_SUGGESTIONS.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {DESIGNATION_SUGGESTIONS.slice(0, 4).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => updateField('designation', s)}
                    className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-700 hover:bg-slate-100"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="experienceYears" className="block text-sm font-medium text-slate-700">
                Total Work / Business Experience (Years) *
              </label>
              <input
                id="experienceYears"
                type="number"
                min="0"
                max="60"
                step="0.5"
                required
                value={formData.experienceYears}
                onChange={(e) => updateField('experienceYears', e.target.value)}
                placeholder="e.g., 4"
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900 tabular-nums placeholder:font-sans focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
              />
              <div className="mt-1.5 flex flex-wrap gap-1">
                {EXPERIENCE_CHIPS.map((yr) => (
                  <button
                    key={yr}
                    type="button"
                    onClick={() => updateField('experienceYears', yr)}
                    className={`rounded border px-2 py-0.5 font-mono text-[11px] ${
                      formData.experienceYears === yr
                        ? 'border-teal-700 bg-teal-50 text-teal-800 font-semibold'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {yr} yr{yr === '1' ? '' : 's'}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="monthlyIncome" className="block text-sm font-medium text-slate-700">
                Net Monthly Income (₹) *
              </label>
              <input
                id="monthlyIncome"
                type="number"
                min="1000"
                required
                value={formData.monthlyIncome}
                onChange={(e) => updateField('monthlyIncome', e.target.value)}
                placeholder="e.g., 65000"
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900 tabular-nums placeholder:font-sans focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
              />
              <div className="mt-1.5 flex flex-wrap gap-1">
                {INCOME_CHIPS.map((chip) => (
                  <button
                    key={chip.val}
                    type="button"
                    onClick={() => updateField('monthlyIncome', chip.val)}
                    className={`rounded border px-2 py-0.5 font-mono text-[11px] ${
                      formData.monthlyIncome === chip.val
                        ? 'border-teal-700 bg-teal-50 text-teal-800 font-semibold'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="loanPurpose" className="block text-sm font-medium text-slate-700">
                Loan Purpose *
              </label>
              <select
                id="loanPurpose"
                required
                value={formData.loanPurpose}
                onChange={(e) => updateField('loanPurpose', e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
              >
                <option value="">Select purpose</option>
                {LOAN_PURPOSE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {LOAN_PURPOSE_OPTIONS.slice(0, 3).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => updateField('loanPurpose', opt)}
                    className={`rounded border px-2 py-0.5 text-[11px] ${
                      formData.loanPurpose === opt
                        ? 'border-teal-700 bg-teal-50 text-teal-800 font-medium'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="loanAmount" className="block text-sm font-medium text-slate-700">
                    Loan Amount (₹) *
                  </label>
                  <input
                    id="loanAmount"
                    type="number"
                    min="10000"
                    max="5000000"
                    step="5000"
                    required
                    value={formData.loanAmount}
                    onChange={(e) => updateField('loanAmount', e.target.value)}
                    placeholder="20000"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900 tabular-nums placeholder:font-sans focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                  />
                </div>

                <div>
                  <label htmlFor="loanTenureMonths" className="block text-sm font-medium text-slate-700">
                    Tenure (Months) *
                  </label>
                  <select
                    id="loanTenureMonths"
                    required
                    value={formData.loanTenureMonths}
                    onChange={(e) => updateField('loanTenureMonths', e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900 tabular-nums focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                  >
                    <option value="6">6 months</option>
                    <option value="12">12 months</option>
                    <option value="24">24 months</option>
                    <option value="36">36 months</option>
                    <option value="48">48 months</option>
                    <option value="60">60 months</option>
                  </select>
                </div>
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {LOAN_AMOUNT_CHIPS.map((chip) => (
                  <button
                    key={chip.val}
                    type="button"
                    onClick={() => updateField('loanAmount', chip.val)}
                    className={`rounded border px-2 py-0.5 font-mono text-[11px] ${
                      formData.loanAmount === chip.val
                        ? 'border-teal-700 bg-teal-50 text-teal-800 font-semibold'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="md:col-span-2 pt-2 border-t border-slate-100">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label htmlFor="panNumber" className="block text-sm font-medium text-slate-700">
                  PAN Card Number {formData.panRequired ? '*' : '(Optional if exempt)'}
                </label>
                <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formData.panRequired}
                    onChange={(e) => updateField('panRequired', e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                  />
                  PAN required for this loan tier
                </label>
              </div>
              <input
                id="panNumber"
                type="text"
                maxLength={10}
                required={formData.panRequired}
                value={formData.panNumber}
                onChange={(e) => updateField('panNumber', e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10))}
                placeholder="ABCDE1234F"
                className="mt-1.5 w-full md:w-1/2 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm uppercase text-slate-900 placeholder:font-sans placeholder:normal-case placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
              />
              <p className="mt-1 text-xs text-slate-500">
                Format: 5 uppercase letters + 4 digits + 1 letter (e.g. ABCDE1234F) · {formData.panNumber.length}/10 characters
              </p>
            </div>
          </div>
        </section>

        {/* Section 4: Required Document Uploads */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 md:p-8">
          <div className="mb-6 border-b border-slate-100 pb-4">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              04. Required Document Uploads
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Uploaded files are encrypted before storage and accessible only to authorized TruScore Finance reviewers.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {docSlots.map((slot) => {
              const selectedFile = docs[slot.key];
              return (
                <div
                  key={slot.key}
                  className={`rounded-lg border p-4 transition-colors ${
                    selectedFile ? 'border-teal-600/40 bg-teal-50/40' : 'border-slate-200 bg-slate-50/60'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-medium text-slate-900">
                        {slot.title} {slot.required ? '*' : '(Optional)'}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500">{slot.hint}</p>
                    </div>
                    {selectedFile ? (
                      <FileCheck className="h-5 w-5 shrink-0 text-teal-700" />
                    ) : (
                      <Upload className="h-5 w-5 shrink-0 text-slate-400" />
                    )}
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-3">
                    <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
                      <span>{selectedFile ? 'Replace File' : 'Choose File'}</span>
                      <input
                        type="file"
                        accept=".pdf,.jpg,.jpeg,.png,.webp"
                        className="sr-only"
                        onChange={(e) => {
                          const file = e.target.files?.[0] || null;
                          onDocChange(slot.key, file);
                        }}
                      />
                    </label>
                    {selectedFile && (
                      <span className="truncate text-xs font-mono text-slate-600 max-w-[180px]" title={selectedFile.name}>
                        {selectedFile.name} ({Math.max(1, Math.round(selectedFile.size / 1024))} KB)
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 rounded-xl border border-slate-200 bg-white p-6">
          <div className="text-sm text-slate-600">
            {allCompleted
              ? 'All mandatory fields, documents, and mobile OTP verification are complete.'
              : 'Complete all mandatory fields and required document uploads above to submit.'}
          </div>
          <button
            type="button"
            disabled={submittingApplication}
            onClick={onSubmitApplication}
            className="rounded-lg bg-teal-700 px-6 py-3 text-sm font-bold tracking-wide text-white transition-colors hover:bg-teal-800 disabled:opacity-60 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2"
          >
            {submittingApplication ? 'Encrypting & Saving...' : 'SUBMIT APPLICATION'}
          </button>
        </div>
      </div>

      {/* Right Sidebar: Application Checklist & Data Protection (no ₹59 fee shown upfront) */}
      <aside className="lg:col-span-4 space-y-6 lg:sticky lg:top-24">
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <h3 className="font-display text-base font-semibold text-slate-900">
            Application Readiness
          </h3>
          <p className="mt-1 text-xs text-slate-500">
            Complete all sections below to submit your application.
          </p>

          <ul className="mt-5 space-y-3">
            {completedChecklist.map((item) => (
              <li key={item.label} className="flex items-start gap-3 text-sm">
                <span
                  className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-xs font-mono font-semibold ${
                    item.done
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-slate-100 text-slate-500 border border-slate-200'
                  }`}
                >
                  {item.done ? '✓' : '·'}
                </span>
                <span className={item.done ? 'text-slate-900 font-medium' : 'text-slate-500'}>
                  {item.label}
                </span>
              </li>
            ))}
          </ul>

          <div className="mt-6 border-t border-slate-100 pt-4 text-xs text-slate-500 space-y-2">
            <div className="flex items-center gap-2 font-medium text-slate-700">
              <Lock className="h-3.5 w-3.5 text-teal-700" />
              <span>Privacy &amp; Compliance Safeguards</span>
            </div>
            <p>
              Aadhaar numbers are masked in the interface, encrypted with AES-256-GCM at rest, and never exposed on public screens or logs.
            </p>
          </div>
        </div>
      </aside>
    </div>
  );
}
