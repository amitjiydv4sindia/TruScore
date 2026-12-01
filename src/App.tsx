import { useCallback, useEffect, useState } from 'react';
import { apiUrl } from './lib/api';
import { TopBar } from './components/TopBar';
import { QuickStartStep, type DetectedLocationInfo } from './components/QuickStartStep';
import { ApplicantFormStep } from './components/ApplicantFormStep';
import { EligibilityCelebrationStep } from './components/EligibilityCelebrationStep';
import { PaymentStep } from './components/PaymentStep';
import { SuccessStep } from './components/SuccessStep';
import { TrackApplicationView } from './components/TrackApplicationView';
import { HowItWorksView } from './components/HowItWorksView';
import { AdminDashboard } from './components/AdminDashboard';
import type {
  ApplicantFormData,
  AppView,
  DraftSessionState,
  FinalSubmissionReceipt,
  OtpVerificationState,
  RuntimeConfigStatus,
  UploadedDocsState,
  VerifiedPaymentState,
} from './types/application';

const INITIAL_FORM_DATA: ApplicantFormData = {
  fullName: '',
  aadhaarNumber: '',
  mobileNumber: '',
  email: '',
  dob: '',
  addressLine: '',
  city: '',
  state: '',
  pinCode: '',
  education: '',
  employmentType: '',
  employerName: '',
  designation: '',
  experienceYears: '',
  monthlyIncome: '',
  loanPurpose: '',
  loanAmount: '20000',
  loanTenureMonths: '12',
  panRequired: true,
  panNumber: '',
};

const INITIAL_DOCS: UploadedDocsState = {
  aadhaar_card: null,
  pan_card: null,
  income_proof: null,
  applicant_photo: null,
};

const INITIAL_OTP: OtpVerificationState = {
  verified: false,
  verificationMethod: null,
  verificationToken: null,
  verifiedAt: null,
  verifiedMobile: null,
};

const SUPPORTED_STATES = [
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

function matchStateOption(rawState: string): string {
  const clean = rawState.trim().toLowerCase();
  if (!clean) return '';
  if (clean.includes('delhi')) return 'Delhi NCR';
  const found = SUPPORTED_STATES.find(
    (s) => s.toLowerCase() === clean || clean.includes(s.toLowerCase())
  );
  return found || '';
}

function isAdult(dobStr: string): boolean {
  const dob = new Date(dobStr);
  if (Number.isNaN(dob.getTime())) return false;
  const today = new Date();
  let age = today.getFullYear() - dob.getFullYear();
  const m = today.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) age--;
  return age >= 18 && age <= 100;
}

export default function App() {
  const [activeView, setActiveView] = useState<AppView>('apply');
  const [workflowStep, setWorkflowStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [config, setConfig] = useState<RuntimeConfigStatus | null>(null);

  const [formData, setFormData] = useState<ApplicantFormData>(INITIAL_FORM_DATA);
  const [docs, setDocs] = useState<UploadedDocsState>(INITIAL_DOCS);
  const [formError, setFormError] = useState<string | null>(null);
  const [detectedLocation, setDetectedLocation] = useState<DetectedLocationInfo | null>(null);
  const [recentMobileNumbers, setRecentMobileNumbers] = useState<string[]>([]);

  const [otpState, setOtpState] = useState<OtpVerificationState>(INITIAL_OTP);
  const [submittingDraft, setSubmittingDraft] = useState(false);

  const [draftSession, setDraftSession] = useState<DraftSessionState | null>(null);
  const [verifiedPayment, setVerifiedPayment] = useState<VerifiedPaymentState | null>(null);
  const [confirmingFinal, setConfirmingFinal] = useState(false);
  const [confirmFinalError, setConfirmFinalError] = useState<string | null>(null);

  const [finalReceipt, setFinalReceipt] = useState<FinalSubmissionReceipt | null>(null);
  const [trackInitialId, setTrackInitialId] = useState('');

  const loadConfig = useCallback(async () => {
    try {
      const resp = await fetch(apiUrl('/api/config/status'));
      if (resp.ok) {
        const data = (await resp.json()) as RuntimeConfigStatus;
        setConfig(data);
      }
    } catch {
      // Non-fatal on initial mount
    }
  }, []);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  const handleLocationDetected = (loc: DetectedLocationInfo) => {
    setDetectedLocation(loc);
    const matchedState = matchStateOption(loc.state);
    setFormData((prev) => ({
      ...prev,
      addressLine: loc.addressLine || prev.addressLine,
      city: loc.city || prev.city,
      state: matchedState || prev.state,
      pinCode: loc.pinCode || prev.pinCode,
    }));
  };

  const resetApplicationWorkflow = () => {
    setFormData(INITIAL_FORM_DATA);
    setDocs(INITIAL_DOCS);
    setFormError(null);
    setOtpState(INITIAL_OTP);
    setDraftSession(null);
    setVerifiedPayment(null);
    setConfirmFinalError(null);
    setFinalReceipt(null);
    setWorkflowStep(1);
    setActiveView('apply');
  };

  const validateFullApplication = (): string | null => {
    if (!otpState.verified || !otpState.verificationToken || otpState.verifiedMobile !== formData.mobileNumber) {
      return 'Mobile OTP verification is required before submitting.';
    }
    if (formData.fullName.trim().length < 2) return 'Please enter your Full Name.';
    if (!/^\d{12}$/.test(formData.aadhaarNumber) || /^(\d)\1{11}$/.test(formData.aadhaarNumber)) {
      return 'Please enter a valid 12-digit Aadhaar Number.';
    }
    if (!/^[6-9]\d{9}$/.test(formData.mobileNumber)) {
      return 'Please enter a valid 10-digit Aadhaar-linked Indian mobile number.';
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(formData.email.trim())) {
      return 'Please enter a valid Email Address.';
    }
    if (!isAdult(formData.dob)) {
      return 'Applicant must be at least 18 years old with a valid Date of Birth.';
    }
    if (
      formData.addressLine.trim().length < 5 ||
      formData.city.trim().length < 2 ||
      !formData.state ||
      !/^\d{6}$/.test(formData.pinCode)
    ) {
      return 'Please complete your Full Address including a valid 6-digit PIN code.';
    }
    if (
      !formData.education ||
      !formData.employmentType ||
      !formData.employerName.trim() ||
      !formData.designation.trim() ||
      !formData.experienceYears
    ) {
      return 'Educational Qualification and Employment Details are mandatory.';
    }
    if (!Number(formData.monthlyIncome) || Number(formData.monthlyIncome) <= 0) {
      return 'Please enter a valid Net Monthly Income.';
    }
    if (!formData.loanPurpose || Number(formData.loanAmount) < 10000) {
      return 'Please select a Loan Purpose and Loan Amount of at least ₹10,000.';
    }
    if (formData.panRequired && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(formData.panNumber)) {
      return 'Please enter a valid 10-character PAN (e.g., ABCDE1234F).';
    }
    if (!formData.panRequired && formData.panNumber && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(formData.panNumber)) {
      return 'Provided PAN format is invalid.';
    }
    if (!docs.aadhaar_card) return 'Please upload your Aadhaar Card copy.';
    if (formData.panRequired && !docs.pan_card) return 'Please upload your PAN Card copy.';
    if (!docs.income_proof) return 'Please upload your latest Income Proof or Bank Statement.';
    if (!docs.applicant_photo) return 'Please upload your Passport-Size Photograph.';
    return null;
  };

  const handleSubmitApplicationDraft = async () => {
    const err = validateFullApplication();
    if (err) {
      setFormError(err);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    setSubmittingDraft(true);
    setFormError(null);

    try {
      const fd = new FormData();
      fd.append('fullName', formData.fullName.trim());
      fd.append('aadhaarNumber', formData.aadhaarNumber);
      fd.append('mobileNumber', formData.mobileNumber);
      fd.append('email', formData.email.trim());
      fd.append('dob', formData.dob);
      fd.append('addressLine', formData.addressLine.trim());
      fd.append('city', formData.city.trim());
      fd.append('state', formData.state);
      fd.append('pinCode', formData.pinCode);
      fd.append('education', formData.education);
      fd.append('employmentType', formData.employmentType);
      fd.append('employerName', formData.employerName.trim());
      fd.append('designation', formData.designation.trim());
      fd.append('experienceYears', formData.experienceYears);
      fd.append('monthlyIncome', formData.monthlyIncome);
      fd.append('loanPurpose', formData.loanPurpose);
      fd.append('loanAmount', formData.loanAmount);
      fd.append('loanTenureMonths', formData.loanTenureMonths);
      fd.append('panRequired', String(formData.panRequired));
      fd.append('panNumber', formData.panNumber);
      fd.append('otpVerificationToken', otpState.verificationToken!);

      if (docs.aadhaar_card) fd.append('aadhaar_card', docs.aadhaar_card);
      if (docs.pan_card) fd.append('pan_card', docs.pan_card);
      if (docs.income_proof) fd.append('income_proof', docs.income_proof);
      if (docs.applicant_photo) fd.append('applicant_photo', docs.applicant_photo);

      const resp = await fetch(apiUrl('/api/applications/draft'), {
        method: 'POST',
        body: fd,
      });

      const data = (await resp.json()) as DraftSessionState & { error?: string };
      if (!resp.ok || !data.draftRef || !data.applicantSessionToken) {
        setFormError(data.error || 'Could not submit application draft.');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      setDraftSession(data);
      // Step 3: Patakha & sound celebration showing Eligible for ₹20,000 only before ₹59 fee demand
      setWorkflowStep(3);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      setFormError('Network error while encrypting and saving application.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setSubmittingDraft(false);
    }
  };

  const handleConfirmAndSubmitFinal = async () => {
    if (!draftSession || !verifiedPayment?.verified) return;
    setConfirmingFinal(true);
    setConfirmFinalError(null);

    try {
      const resp = await fetch(
        apiUrl(`/api/applications/${encodeURIComponent(draftSession.draftRef)}/confirm`),
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${draftSession.applicantSessionToken}`,
          },
        }
      );

      const data = (await resp.json()) as FinalSubmissionReceipt & { error?: string };
      if (!resp.ok || !data.applicationId) {
        setConfirmFinalError(data.error || 'Could not finalize application submission.');
        return;
      }

      setFinalReceipt(data);
      setWorkflowStep(5);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      setConfirmFinalError('Network error while generating final Application ID.');
    } finally {
      setConfirmingFinal(false);
    }
  };

  // Top progress steps omit ₹59 until Step 4 PaymentStep is reached
  const stepsMeta = [
    { step: 1, title: '01. Mobile, Name & Photo' },
    { step: 2, title: '02. KYC & Loan Details' },
    { step: 3, title: '03. Eligibility Check' },
    { step: 4, title: '04. Verification & Payment' },
    { step: 5, title: '05. Confirmation' },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <TopBar
        activeView={activeView}
        onNavigate={(view) => setActiveView(view)}
        onStartApplication={resetApplicationWorkflow}
      />

      <main className="mx-auto w-full max-w-7xl flex-1 px-6 py-8 md:py-10">
        {activeView === 'apply' && (
          <div className="space-y-8">
            {/* Hero Intro & Step Indicator (no ₹59 shown at top) */}
            <div className="flex flex-col gap-6 border-b border-slate-200 pb-6 lg:flex-row lg:items-end lg:justify-between">
              <div className="max-w-2xl">
                <p className="text-xs font-medium text-teal-800">
                  TruScore Finance · Your Trust, Your Financial Growth
                </p>
                <h1 className="mt-1.5 font-display text-2xl md:text-3xl font-bold tracking-tight text-slate-900 text-balance">
                  Credit Application &amp; Verification Portal
                </h1>
                <p className="mt-2 text-sm text-slate-600">
                  Start with your name, current location, Aadhaar-linked mobile number, and photograph, then complete your encrypted KYC profile.
                </p>
              </div>

              <ol className="flex flex-wrap items-center gap-2 text-xs">
                {stepsMeta.map((item) => {
                  const isActive = workflowStep === item.step;
                  const isCompleted = workflowStep > item.step;
                  return (
                    <li
                      key={item.step}
                      className={`rounded-lg border px-3 py-2 font-medium whitespace-nowrap ${
                        isActive
                          ? 'border-teal-700 bg-teal-700 text-white'
                          : isCompleted
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                          : 'border-slate-200 bg-white text-slate-500'
                      }`}
                    >
                      {item.title}
                    </li>
                  );
                })}
              </ol>
            </div>

            {workflowStep === 1 && (
              <QuickStartStep
                fullName={formData.fullName}
                mobileNumber={formData.mobileNumber}
                photoFile={docs.applicant_photo}
                config={config}
                otpState={otpState}
                detectedLocation={detectedLocation}
                recentMobileNumbers={recentMobileNumbers}
                onUpdateName={(name) => setFormData((prev) => ({ ...prev, fullName: name }))}
                onUpdateMobile={(mobile) => {
                  setFormData((prev) => ({ ...prev, mobileNumber: mobile }));
                  if (otpState.verifiedMobile !== mobile) {
                    setOtpState(INITIAL_OTP);
                  }
                }}
                onPhotoChange={(file) => setDocs((prev) => ({ ...prev, applicant_photo: file }))}
                onLocationDetected={handleLocationDetected}
                onVerified={(state) => {
                  setOtpState(state);
                  if (state.verifiedMobile) {
                    setRecentMobileNumbers((prev) =>
                      prev.includes(state.verifiedMobile!)
                        ? prev
                        : [state.verifiedMobile!, ...prev].slice(0, 3)
                    );
                  }
                }}
                onProceedToDetails={() => {
                  setFormError(null);
                  setWorkflowStep(2);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
              />
            )}

            {workflowStep === 2 && (
              <ApplicantFormStep
                formData={formData}
                onChange={(next) => setFormData(next)}
                docs={docs}
                onDocChange={(key, file) => setDocs((prev) => ({ ...prev, [key]: file }))}
                otpState={otpState}
                onLocationDetected={handleLocationDetected}
                onBackToStart={() => {
                  setWorkflowStep(1);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                onSubmitApplication={handleSubmitApplicationDraft}
                submittingApplication={submittingDraft}
                validationError={formError}
              />
            )}

            {workflowStep === 3 && draftSession && (
              <EligibilityCelebrationStep
                draft={draftSession}
                onProceedToFee={() => {
                  setWorkflowStep(4);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
              />
            )}

            {workflowStep === 4 && draftSession && (
              <PaymentStep
                draft={draftSession}
                config={config}
                verifiedPayment={verifiedPayment}
                onPaymentVerified={(payment) => setVerifiedPayment(payment)}
                onConfirmAndSubmit={handleConfirmAndSubmitFinal}
                confirming={confirmingFinal}
                confirmError={confirmFinalError}
              />
            )}

            {workflowStep === 5 && finalReceipt && (
              <SuccessStep
                receipt={finalReceipt}
                onTrackApplication={(appId) => {
                  setTrackInitialId(appId);
                  setActiveView('track');
                }}
                onStartNew={resetApplicationWorkflow}
              />
            )}
          </div>
        )}

        {activeView === 'track' && <TrackApplicationView initialId={trackInitialId} />}

        {activeView === 'how-it-works' && (
          <HowItWorksView onStartApplication={resetApplicationWorkflow} />
        )}

        {activeView === 'admin' && (
          <AdminDashboard config={config} onConfigRefresh={loadConfig} />
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white py-6 print:hidden">
        <div className="mx-auto flex max-w-7xl flex-col sm:flex-row items-center justify-between gap-3 px-6 text-xs text-slate-500">
          <span>TruScore Finance · Your Trust, Your Financial Growth</span>
          <span>AES-256 Encrypted KYC Storage · Verified Application &amp; Payment Workflow</span>
        </div>
      </footer>
    </div>
  );
}
