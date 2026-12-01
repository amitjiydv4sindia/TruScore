import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const DATA_DIR = path.resolve(process.cwd(), 'data');
export const UPLOAD_DIR = path.resolve(DATA_DIR, 'encrypted_docs');
export const DB_PATH = path.resolve(DATA_DIR, 'truscore.db');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS admin_credentials (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    password_hash TEXT NOT NULL,
    claimed_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS applications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    draft_ref TEXT NOT NULL UNIQUE,
    application_id TEXT UNIQUE,
    applicant_session_hash TEXT NOT NULL,
    full_name TEXT NOT NULL,
    aadhaar_encrypted TEXT NOT NULL,
    aadhaar_last4 TEXT NOT NULL,
    mobile_number TEXT NOT NULL,
    mobile_verified INTEGER NOT NULL DEFAULT 0,
    verification_method TEXT NOT NULL DEFAULT 'UNVERIFIED',
    mobile_verified_at TEXT,
    email TEXT NOT NULL,
    dob TEXT NOT NULL,
    address_encrypted TEXT NOT NULL,
    education TEXT NOT NULL,
    employment_type TEXT NOT NULL,
    employer_name TEXT NOT NULL,
    designation TEXT NOT NULL,
    experience_years TEXT NOT NULL,
    monthly_income REAL NOT NULL,
    loan_purpose TEXT NOT NULL,
    loan_amount REAL NOT NULL,
    loan_tenure_months INTEGER NOT NULL,
    pan_required INTEGER NOT NULL DEFAULT 1,
    pan_encrypted TEXT,
    pan_masked TEXT,
    application_status TEXT NOT NULL DEFAULT 'DRAFT_VERIFIED',
    payment_status TEXT NOT NULL DEFAULT 'UNPAID',
    admin_notes TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    submitted_at TEXT
  );

  CREATE TABLE IF NOT EXISTS documents (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    draft_ref TEXT NOT NULL,
    doc_type TEXT NOT NULL,
    original_name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    file_size INTEGER NOT NULL,
    encrypted_filename TEXT NOT NULL UNIQUE,
    uploaded_at TEXT NOT NULL,
    FOREIGN KEY (draft_ref) REFERENCES applications(draft_ref) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    draft_ref TEXT NOT NULL,
    application_id TEXT,
    gateway TEXT NOT NULL DEFAULT 'RAZORPAY',
    razorpay_order_id TEXT NOT NULL UNIQUE,
    razorpay_payment_id TEXT UNIQUE,
    razorpay_signature_verified INTEGER NOT NULL DEFAULT 0,
    gateway_api_verified INTEGER NOT NULL DEFAULT 0,
    amount_paise INTEGER NOT NULL DEFAULT 5900,
    currency TEXT NOT NULL DEFAULT 'INR',
    payment_method TEXT,
    upi_vpa TEXT,
    status TEXT NOT NULL,
    failure_reason TEXT,
    created_at TEXT NOT NULL,
    verified_at TEXT,
    FOREIGN KEY (draft_ref) REFERENCES applications(draft_ref) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    actor TEXT NOT NULL,
    action TEXT NOT NULL,
    target_ref TEXT,
    details TEXT,
    created_at TEXT NOT NULL
  );
`);

export function writeAuditLog(actor: string, action: string, targetRef?: string, details?: string): void {
  const stmt = db.prepare(
    'INSERT INTO audit_logs (actor, action, target_ref, details, created_at) VALUES (?, ?, ?, ?, ?)'
  );
  stmt.run(actor, action, targetRef ?? null, details ?? null, new Date().toISOString());
}
