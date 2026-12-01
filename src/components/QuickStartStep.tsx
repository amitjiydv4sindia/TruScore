import { useEffect, useState } from 'react';
import { apiUrl } from '../lib/api';
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  MapPin,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  User,
} from 'lucide-react';
import type {
  OtpVerificationState,
  RuntimeConfigStatus,
} from '../types/application';

export interface DetectedLocationInfo {
  lat: number;
  lon: number;
  addressLine: string;
  city: string;
  state: string;
  pinCode: string;
  displayName: string;
}

interface QuickStartStepProps {
  fullName: string;
  mobileNumber: string;
  photoFile: File | null;
  config: RuntimeConfigStatus | null;
  otpState: OtpVerificationState;
  detectedLocation: DetectedLocationInfo | null;
  recentMobileNumbers: string[];
  onUpdateName: (name: string) => void;
  onUpdateMobile: (mobile: string) => void;
  onPhotoChange: (file: File | null) => void;
  onLocationDetected: (loc: DetectedLocationInfo) => void;
  onVerified: (state: OtpVerificationState) => void;
  onProceedToDetails: () => void;
}

const MOBILE_PREFIX_SUGGESTIONS = ['98', '99', '97', '96', '88', '70'];

function toTitleCase(val: string): string {
  return val
    .split(/\s+/)
    .map((part) => (part ? part[0].toUpperCase() + part.slice(1).toLowerCase() : ''))
    .join(' ');
}

export function QuickStartStep({
  fullName,
  mobileNumber,
  photoFile,
  config,
  otpState,
  detectedLocation,
  recentMobileNumbers,
  onUpdateName,
  onUpdateMobile,
  onPhotoChange,
  onLocationDetected,
  onVerified,
  onProceedToDetails,
}: QuickStartStepProps) {
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const [previewDemoOtp, setPreviewDemoOtp] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);

  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [mobileFocused, setMobileFocused] = useState(false);

  useEffect(() => {
    if (!photoFile) {
      setPhotoPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(photoFile);
    setPhotoPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [photoFile]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const isVerifiedForCurrentMobile =
    otpState.verified && otpState.verifiedMobile === mobileNumber;

  const isLiveConfigured = Boolean(config?.otp.configured);
  const isAadhaarGateway = config?.otp.verificationMethod === 'AADHAAR_OTP_AUTH';

  const handleDetectLocation = () => {
    setLocationError(null);
    if (!navigator.geolocation) {
      setLocationError('Geolocation is not supported on this device/browser.');
      return;
    }

    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const lat = position.coords.latitude;
        const lon = position.coords.longitude;
        try {
          const resp = await fetch(
            apiUrl(`/api/location/reverse?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}`)
          );
          const data = (await resp.json()) as DetectedLocationInfo;
          onLocationDetected({
            lat: data.lat ?? lat,
            lon: data.lon ?? lon,
            addressLine: data.addressLine || '',
            city: data.city || '',
            state: data.state || '',
            pinCode: data.pinCode || '',
            displayName: data.displayName || `${lat.toFixed(4)}, ${lon.toFixed(4)}`,
          });
        } catch {
          onLocationDetected({
            lat,
            lon,
            addressLine: '',
            city: '',
            state: '',
            pinCode: '',
            displayName: `${lat.toFixed(4)}, ${lon.toFixed(4)}`,
          });
        } finally {
          setLocating(false);
        }
      },
      (err) => {
        setLocating(false);
        if (err.code === err.PERMISSION_DENIED) {
          setLocationError('Location permission denied. Allow location access in browser/app settings.');
        } else {
          setLocationError('Unable to detect current GPS location. Please try again.');
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  };

  const handleSendOtp = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setPreviewDemoOtp(null);

    if (fullName.trim().length < 2) {
      setErrorMsg('Please enter your Full Name before requesting an OTP.');
      return;
    }
    if (!/^[6-9]\d{9}$/.test(mobileNumber)) {
      setErrorMsg('Enter a valid 10-digit Indian mobile number starting with 6-9.');
      return;
    }

    setSending(true);
    try {
      const resp = await fetch(apiUrl('/api/otp/send'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mobileNumber,
          demoMode: !isLiveConfigured,
        }),
      });
      const rawText = await resp.text();
      let data: {
        challengeId?: string;
        expiresInSeconds?: number;
        verificationMethod?: string;
        provider?: string;
        demoOtp?: string;
        error?: string;
      } = {};
      try {
        data = JSON.parse(rawText);
      } catch {
        // Non-JSON response
      }

      if (!resp.ok || !data.challengeId) {
        setErrorMsg(data.error || `Unable to send OTP (HTTP ${resp.status}).`);
        return;
      }

      setChallengeId(data.challengeId);
      setCooldown(30);
      if (data.demoOtp) {
        setPreviewDemoOtp(data.demoOtp);
        setInfoMsg(
          `Preview Demo OTP generated for +91 ${mobileNumber}. Live SMS gateway is not connected yet, so this session is labeled as Demo Mobile OTP (not Aadhaar authentication).`
        );
      } else {
        setInfoMsg(
          `A verification OTP has been dispatched to +91 ${mobileNumber}. It expires in ${Math.round((data.expiresInSeconds || 300) / 60)} minutes.`
        );
      }
    } catch {
      setErrorMsg('Unable to reach OTP server. Please check your connection and try again.');
    } finally {
      setSending(false);
    }
  };

  const handleVerifyOtp = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    if (!challengeId) {
      setErrorMsg('Please send an OTP first.');
      return;
    }
    if (!/^\d{4,8}$/.test(otpCode.trim())) {
      setErrorMsg('Enter the numeric 6-digit OTP code.');
      return;
    }

    setVerifying(true);
    try {
      const resp = await fetch(apiUrl('/api/otp/verify'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          challengeId,
          mobileNumber,
          otpCode: otpCode.trim(),
        }),
      });
      const rawText = await resp.text();
      let data: {
        verified?: boolean;
        verificationMethod?: 'AADHAAR_OTP_AUTH' | 'MOBILE_SMS_OTP' | 'DEMO_MOBILE_OTP';
        verificationToken?: string;
        verifiedAt?: string;
        error?: string;
      } = {};
      try {
        data = JSON.parse(rawText);
      } catch {
        // Non-JSON response
      }

      if (!resp.ok || !data.verified || !data.verificationToken) {
        setErrorMsg(data.error || `OTP verification failed (HTTP ${resp.status}).`);
        return;
      }

      onVerified({
        verified: true,
        verificationMethod: data.verificationMethod || 'MOBILE_SMS_OTP',
        verificationToken: data.verificationToken,
        verifiedAt: data.verifiedAt || new Date().toISOString(),
        verifiedMobile: mobileNumber,
      });
      setOtpCode('');
      setPreviewDemoOtp(null);
    } catch {
      setErrorMsg('Unable to reach OTP verification server. Please check your connection and retry.');
    } finally {
      setVerifying(false);
    }
  };

  const handleProceed = () => {
    setErrorMsg(null);
    if (fullName.trim().length < 2) {
      setErrorMsg('Full Name is required.');
      return;
    }
    if (!/^[6-9]\d{9}$/.test(mobileNumber)) {
      setErrorMsg('Valid 10-digit Aadhaar-linked mobile number is required.');
      return;
    }
    if (!photoFile) {
      setErrorMsg('Please upload your passport-size photograph or live selfie.');
      return;
    }
    if (!isVerifiedForCurrentMobile) {
      setErrorMsg('Please verify your mobile number via OTP before proceeding.');
      return;
    }
    onProceedToDetails();
  };

  const formattedTitleCase = toTitleCase(fullName);
  const showTitleCaseSuggestion =
    fullName.trim().length >= 2 && formattedTitleCase !== fullName.trim();

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-start">
      <div className="lg:col-span-8 space-y-6">
        <section className="rounded-xl border border-slate-200 bg-white p-6 md:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-5">
            <div>
              <h2 className="font-display text-xl font-semibold text-slate-900">
                01. Applicant Profile, Location &amp; Mobile Verification
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Enter your full name, Aadhaar-linked mobile number, current location, and photograph, then verify your mobile OTP.
              </p>
            </div>
            <button
              type="button"
              disabled={locating}
              onClick={handleDetectLocation}
              className="inline-flex items-center gap-2 rounded-lg border border-teal-700/30 bg-teal-50 px-3.5 py-2 text-xs font-semibold text-teal-800 hover:bg-teal-100 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              {locating ? (
                <>
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  Detecting Location...
                </>
              ) : (
                <>
                  <MapPin className="h-3.5 w-3.5" />
                  {detectedLocation ? 'Update Current Location' : 'Use Current Location'}
                </>
              )}
            </button>
          </div>

          {errorMsg && (
            <div role="alert" className="mt-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              {errorMsg}
            </div>
          )}

          {locationError && (
            <div role="alert" className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
              {locationError}
            </div>
          )}

          {detectedLocation && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-4 py-2.5 text-xs text-emerald-900">
              <div className="flex items-center gap-2">
                <MapPin className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
                <span>
                  Current Location Detected:{' '}
                  <strong className="font-semibold">
                    {[detectedLocation.city, detectedLocation.state, detectedLocation.pinCode]
                      .filter(Boolean)
                      .join(', ') || detectedLocation.displayName}
                  </strong>
                </span>
              </div>
              <span className="font-mono text-[11px] text-emerald-800 tabular-nums">
                {detectedLocation.lat.toFixed(4)}, {detectedLocation.lon.toFixed(4)}
              </span>
            </div>
          )}

          <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-12">
            {/* Photo Upload Box */}
            <div className="md:col-span-4 flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-slate-50 p-5 text-center">
              {photoPreviewUrl ? (
                <img
                  src={photoPreviewUrl}
                  alt="Applicant photograph preview"
                  className="h-28 w-28 rounded-xl object-cover border border-slate-300"
                />
              ) : (
                <div className="flex h-28 w-28 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white text-slate-400">
                  <User className="h-10 w-10" />
                </div>
              )}

              <p className="mt-3 text-xs font-semibold text-slate-800">
                Applicant Photo *
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                JPG, PNG, or WEBP up to 5 MB
              </p>

              <label className="mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100">
                <Camera className="h-3.5 w-3.5 text-teal-700" />
                <span>{photoFile ? 'Change Photo' : 'Upload Photo'}</span>
                <input
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp"
                  capture="user"
                  className="sr-only"
                  onChange={(e) => {
                    const file = e.target.files?.[0] || null;
                    onPhotoChange(file);
                  }}
                />
              </label>

              {photoFile && (
                <span className="mt-2 truncate max-w-full font-mono text-[11px] text-teal-800">
                  {photoFile.name}
                </span>
              )}
            </div>

            {/* Name, Mobile & OTP Fields */}
            <div className="md:col-span-8 space-y-5">
              <div>
                <label htmlFor="qsFullName" className="block text-sm font-medium text-slate-700">
                  Full Name (as per Aadhaar) *
                </label>
                <input
                  id="qsFullName"
                  name="name"
                  type="text"
                  autoComplete="name"
                  required
                  value={fullName}
                  onChange={(e) => onUpdateName(e.target.value)}
                  placeholder="e.g., Aarav Sharma"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                />
                <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-slate-500">Suggestion: Enter First + Last Name as printed on Aadhaar</span>
                  {showTitleCaseSuggestion && (
                    <button
                      type="button"
                      onClick={() => onUpdateName(formattedTitleCase)}
                      className="rounded border border-teal-200 bg-teal-50 px-2 py-0.5 text-[11px] font-medium text-teal-800 hover:bg-teal-100"
                    >
                      Format as “{formattedTitleCase}”
                    </button>
                  )}
                </div>
              </div>

              <div>
                <label htmlFor="qsMobileNumber" className="block text-sm font-medium text-slate-700">
                  Aadhaar-Linked Mobile Number *
                </label>
                <div className="mt-1.5 flex flex-col sm:flex-row gap-3">
                  <div className="flex flex-1 rounded-lg border border-slate-300 bg-white focus-within:border-teal-700 focus-within:ring-2 focus-within:ring-teal-700/20">
                    <span className="inline-flex items-center border-r border-slate-200 bg-slate-50 px-3 font-mono text-sm text-slate-600 rounded-l-lg">
                      +91
                    </span>
                    <input
                      id="qsMobileNumber"
                      name="tel"
                      type="tel"
                      autoComplete="tel-national"
                      list="mobile-suggestions-list"
                      inputMode="numeric"
                      maxLength={10}
                      required
                      disabled={isVerifiedForCurrentMobile}
                      onFocus={() => setMobileFocused(true)}
                      onBlur={() => window.setTimeout(() => setMobileFocused(false), 180)}
                      value={mobileNumber}
                      onChange={(e) => {
                        const next = e.target.value.replace(/\D/g, '').slice(0, 10);
                        onUpdateMobile(next);
                        setChallengeId(null);
                        setOtpCode('');
                        setPreviewDemoOtp(null);
                      }}
                      placeholder="10-digit mobile number"
                      className="w-full rounded-r-lg px-3.5 py-2.5 font-mono text-sm text-slate-900 tabular-nums placeholder:font-sans placeholder:text-slate-400 disabled:bg-slate-50 disabled:text-slate-600 focus:outline-none"
                    />
                  </div>

                  <datalist id="mobile-suggestions-list">
                    {recentMobileNumbers.map((num) => (
                      <option key={num} value={num} />
                    ))}
                  </datalist>

                  {!isVerifiedForCurrentMobile && (
                    <button
                      type="button"
                      disabled={sending || cooldown > 0}
                      onClick={handleSendOtp}
                      className="inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      {sending ? (
                        <>
                          <RefreshCw className="h-4 w-4 animate-spin" />
                          Sending...
                        </>
                      ) : challengeId ? (
                        cooldown > 0 ? `Resend OTP (${cooldown}s)` : 'Resend OTP'
                      ) : (
                        <>
                          <Smartphone className="h-4 w-4" />
                          {isLiveConfigured ? 'Send OTP' : 'Send Demo OTP'}
                        </>
                      )}
                    </button>
                  )}
                </div>

                {/* Live suggestions while entering mobile number */}
                {!isVerifiedForCurrentMobile && (mobileFocused || mobileNumber.length < 10) && (
                  <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="text-slate-500">
                      {mobileNumber.length === 0
                        ? 'Quick start prefix:'
                        : `${mobileNumber.length}/10 digits${/^[6-9]\d{9}$/.test(mobileNumber) ? ' · Ready for OTP' : ' · Must start with 6, 7, 8, or 9'}`}
                    </span>
                    {mobileNumber.length === 0 &&
                      MOBILE_PREFIX_SUGGESTIONS.map((prefix) => (
                        <button
                          key={prefix}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            onUpdateMobile(prefix);
                          }}
                          className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] text-slate-700 hover:bg-slate-100"
                        >
                          {prefix}…
                        </button>
                      ))}
                    {recentMobileNumbers.map((savedNum) => (
                      <button
                        key={savedNum}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          onUpdateMobile(savedNum);
                        }}
                        className="rounded border border-teal-200 bg-teal-50 px-2 py-0.5 font-mono text-[11px] font-medium text-teal-800 hover:bg-teal-100"
                      >
                        Use +91 {savedNum}
                      </button>
                    ))}
                  </div>
                )}

                <p className="mt-1.5 text-xs text-slate-500">
                  {isAadhaarGateway
                    ? 'Verified via authorized Aadhaar OTP gateway.'
                    : isLiveConfigured
                    ? 'Verified via compliant SMS OTP (Mobile Verification).'
                    : 'Preview Demo OTP mode active until live SMS gateway credentials are configured.'}
                </p>
              </div>

              {infoMsg && !isVerifiedForCurrentMobile && (
                <div className="rounded-lg border border-teal-200 bg-teal-50 px-4 py-3 text-xs text-teal-900 space-y-2">
                  <p>{infoMsg}</p>
                  {previewDemoOtp && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-teal-300 bg-white px-3 py-2">
                      <div>
                        <span className="font-medium text-slate-700">Preview Demo OTP Code: </span>
                        <span className="font-mono text-base font-bold tracking-widest text-teal-800 tabular-nums">
                          {previewDemoOtp}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setOtpCode(previewDemoOtp)}
                        className="rounded border border-teal-200 bg-teal-50 px-2.5 py-1 text-[11px] font-semibold text-teal-800 hover:bg-teal-100"
                      >
                        Auto-fill OTP
                      </button>
                    </div>
                  )}
                </div>
              )}

              {challengeId && !isVerifiedForCurrentMobile && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                  <label htmlFor="qsOtpCode" className="block text-xs font-semibold text-slate-800">
                    Enter 6-Digit Verification OTP
                  </label>
                  <div className="mt-2.5 flex flex-col sm:flex-row gap-3">
                    <input
                      id="qsOtpCode"
                      type="text"
                      autoComplete="one-time-code"
                      inputMode="numeric"
                      maxLength={8}
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 8))}
                      placeholder="Enter OTP"
                      className="w-full sm:w-48 rounded-lg border border-slate-300 bg-white px-3.5 py-2 font-mono text-base tracking-widest text-slate-900 tabular-nums placeholder:tracking-normal placeholder:font-sans placeholder:text-sm focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                    />
                    <button
                      type="button"
                      disabled={verifying}
                      onClick={handleVerifyOtp}
                      className="rounded-lg bg-teal-700 px-5 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      {verifying ? 'Verifying...' : 'Verify OTP'}
                    </button>
                  </div>
                </div>
              )}

              {isVerifiedForCurrentMobile && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4">
                  <div className="flex items-start gap-2.5">
                    <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-700 mt-0.5" />
                    <div>
                      <p className="text-sm font-semibold text-emerald-900">
                        Verified —{' '}
                        {otpState.verificationMethod === 'AADHAAR_OTP_AUTH'
                          ? 'Authorized Aadhaar OTP Verified'
                          : otpState.verificationMethod === 'DEMO_MOBILE_OTP'
                          ? 'Demo Mobile OTP Verified (Preview Only)'
                          : 'Mobile Number Verified (SMS OTP)'}
                      </p>
                      <p className="mt-0.5 text-xs text-emerald-800">
                        +91 {mobileNumber} verified. Proceed to complete your Aadhaar, KYC, employment, and document details.
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 rounded-xl border border-slate-200 bg-white p-6">
          <div className="text-sm text-slate-600">
            Complete Name, Mobile OTP Verification, and Photo upload to unlock the full credit application form.
          </div>
          <button
            type="button"
            onClick={handleProceed}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-teal-700 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-teal-800 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2"
          >
            <span>Continue to Application Form</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Right Brand Card with Uploaded TruScore Logo */}
      <aside className="lg:col-span-4 rounded-xl border border-slate-200 bg-white p-6 space-y-5">
        <div className="flex flex-col items-center text-center border-b border-slate-100 pb-5">
          <img
            src="/assets/aistudio/truscore_b9fe4fa0.jpeg"
            alt="TruScore — Your Trust, Your Financial Growth"
            referrerPolicy="no-referrer"
            className="h-28 w-28 rounded-xl object-contain"
          />
          <h3 className="mt-3 font-display text-base font-bold text-slate-900">
            TruScore Finance
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Your Trust, Your Financial Growth
          </p>
        </div>

        <div className="space-y-3 text-xs leading-relaxed text-slate-600">
          <div className="flex items-center gap-2 font-semibold text-slate-800">
            <ShieldCheck className="h-4 w-4 text-teal-700" />
            <span>Step-by-Step Verification</span>
          </div>
          <p>
            1. Start with your Full Name, Current Location, Mobile OTP verification, and Photograph.
          </p>
          <p>
            2. Smart input suggestions help you quickly fill Aadhaar, address, employment, income, loan requirements, PAN, and supporting KYC documents.
          </p>
          <p>
            3. All sensitive fields and files are protected using AES-256-GCM encryption on the server.
          </p>
        </div>
      </aside>
    </div>
  );
}
