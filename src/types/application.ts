export type AppView = 'apply' | 'track' | 'how-it-works' | 'admin';

export interface RuntimeConfigStatus {
  otp: {
    configured: boolean;
    provider: 'AADHAAR_AUA' | 'TWILIO_VERIFY' | 'MSG91' | 'FAST2SMS' | 'DEMO_PREVIEW' | 'UNCONFIGURED';
    verificationMethod: 'AADHAAR_OTP_AUTH' | 'MOBILE_SMS_OTP' | 'DEMO_MOBILE_OTP';
    label: string;
    requiredEnvVars: string[];
  };
  razorpay: {
    configured: boolean;
    feeInr: number;
    upiId: string;
    merchantName: string;
  };
  security: {
    persistentEncryptionKey: boolean;
  };
  admin: {
    envPasscodeConfigured: boolean;
    adminClaimed: boolean;
  };
}

export interface ApplicantFormData {
  fullName: string;
  aadhaarNumber: string;
  mobileNumber: string;
  email: string;
  dob: string;
  addressLine: string;
  city: string;
  state: string;
  pinCode: string;
  education: string;
  employmentType: string;
  employerName: string;
  designation: string;
  experienceYears: string;
  monthlyIncome: string;
  loanPurpose: string;
  loanAmount: string;
  loanTenureMonths: string;
  panRequired: boolean;
  panNumber: string;
}

export interface UploadedDocsState {
  aadhaar_card: File | null;
  pan_card: File | null;
  income_proof: File | null;
  applicant_photo: File | null;
}

export interface OtpVerificationState {
  verified: boolean;
  verificationMethod: 'AADHAAR_OTP_AUTH' | 'MOBILE_SMS_OTP' | 'DEMO_MOBILE_OTP' | null;
  verificationToken: string | null;
  verifiedAt: string | null;
  verifiedMobile: string | null;
}

export interface DraftSessionState {
  draftRef: string;
  applicantSessionToken: string;
  fullName: string;
  maskedAadhaar: string;
  mobileVerified: boolean;
  verificationMethod: 'AADHAAR_OTP_AUTH' | 'MOBILE_SMS_OTP' | 'DEMO_MOBILE_OTP';
  paymentStatus: 'UNPAID' | 'PENDING' | 'FAILED' | 'PAID';
  applicationStatus: string;
}

export interface VerifiedPaymentState {
  verified: boolean;
  paymentStatus: 'PAID';
  razorpayOrderId: string;
  razorpayPaymentId: string;
  amountInr: number;
  paymentMethod: string;
  upiVpa: string | null;
  verifiedAt: string;
}

export interface FinalSubmissionReceipt {
  applicationId: string;
  applicantName: string;
  submittedAt: string;
  paymentStatus: 'PAID';
  amountInr: number;
  applicationStatus: string;
  razorpayPaymentId: string;
  verificationMethod: string;
}

export interface AdminApplicationSummary {
  draftRef: string;
  applicationId: string | null;
  fullName: string;
  maskedAadhaar: string;
  mobileNumber: string;
  mobileVerified: boolean;
  verificationMethod: string;
  email: string;
  loanPurpose: string;
  loanAmount: number;
  loanTenureMonths: number;
  monthlyIncome: number;
  applicationStatus: string;
  paymentStatus: string;
  razorpayPaymentId: string | null;
  docCount: number;
  createdAt: string;
  submittedAt: string | null;
  updatedAt: string;
}

export interface AdminApplicationDetail {
  application: {
    draftRef: string;
    applicationId: string | null;
    fullName: string;
    maskedAadhaar: string;
    mobileNumber: string;
    mobileVerified: boolean;
    verificationMethod: string;
    mobileVerifiedAt: string | null;
    email: string;
    dob: string;
    address: {
      addressLine?: string;
      city?: string;
      state?: string;
      pinCode?: string;
    };
    education: string;
    employmentType: string;
    employerName: string;
    designation: string;
    experienceYears: string;
    monthlyIncome: number;
    loanPurpose: string;
    loanAmount: number;
    loanTenureMonths: number;
    panRequired: boolean;
    panNumber: string | null;
    applicationStatus: string;
    paymentStatus: string;
    adminNotes: string | null;
    createdAt: string;
    submittedAt: string | null;
    updatedAt: string;
  };
  documents: Array<{
    id: number;
    doc_type: string;
    original_name: string;
    mime_type: string;
    file_size: number;
    uploaded_at: string;
  }>;
  payments: Array<{
    id: number;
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
  }>;
  decryptionWarning: string | null;
}
