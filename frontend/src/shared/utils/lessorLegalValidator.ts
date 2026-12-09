import i18n from '@shared/i18n';
import type { LessorApplicationPayload } from '@shared/types/marketplace';

/** Internal Vietnam CCCD 63 province code set used quietly for strict anti-fraud checking. */
const CCCD_PROVINCE_CODES = new Set([
  '001', '002', '004', '006', '008',
  '010', '011', '012', '014', '015',
  '017', '019', '020', '022', '024',
  '025', '026', '027', '030', '031',
  '033', '034', '035', '036', '037',
  '038', '040', '042', '044', '045',
  '046', '048', '049', '051', '052',
  '054', '056', '058', '060', '062',
  '064', '066', '067', '068', '070',
  '072', '074', '075', '077',
  '079', '080', '082', '083', '084',
  '086', '087', '089', '091', '092',
  '093', '094', '095', '096',
]);

const MST_WEIGHTS = [31, 29, 23, 19, 17, 13, 7, 5, 3];
const VN_PHONE_REGEX = /^0(3[2-9]|5[25689]|7[06-9]|8[1-9]|9[0-9])\d{7}$/;

export function normalizeVietnameseName(input: string): string {
  return input
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isValidVietnamTaxCode(rawTaxCode: string): boolean {
  const trimmed = rawTaxCode.trim();
  if (!/^\d{10}(-\d{3})?$/.test(trimmed)) return false;
  if (trimmed.length === 14 && Number(trimmed.slice(11)) < 1) return false;
  const base10 = trimmed.slice(0, 10);
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += Number(base10[i]) * MST_WEIGHTS[i];
  }
  const remainder = sum % 11;
  if (remainder === 0) return false;
  return Number(base10[9]) === 10 - remainder;
}

function calcAgeYears(dateStr: string, ref: Date): number | null {
  if (!dateStr) return null;
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return null;
  let age = ref.getFullYear() - d.getFullYear();
  const mDiff = ref.getMonth() - d.getMonth();
  if (mDiff < 0 || (mDiff === 0 && ref.getDate() < d.getDate())) {
    age -= 1;
  }
  return age;
}

/**
 * Validates step fields internally and returns concise user-facing messages
 * WITHOUT revealing algorithmic checksums or anti-fraud thresholds.
 */
export function validateLessorStep(
  step: 1 | 2 | 3,
  payload: LessorApplicationPayload,
  now = new Date()
): { valid: boolean; error: string | null } {
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  if (step === 1) {
    if (payload.legalEntityName.trim().length < 3 || payload.representativeFullName.trim().length < 3) {
      return { valid: false, error: i18n.t('sharedExtra.validator.missingEntityOrRep') };
    }
    const entityNorm = normalizeVietnameseName(payload.legalEntityName);
    if (
      payload.businessType === 'HOUSEHOLD_BUSINESS' &&
      (entityNorm.includes('TAP DOAN') || entityNorm.includes('CO PHAN') || entityNorm.includes('TNHH'))
    ) {
      return { valid: false, error: i18n.t('sharedExtra.validator.householdEntityMismatch') };
    }
    const age = calcAgeYears(payload.representativeDob, todayMidnight);
    if (age === null || age < 18 || age > 95) {
      return { valid: false, error: i18n.t('sharedExtra.validator.invalidRepDob') };
    }
    const cccd = payload.cccdNumber.trim();
    const dob = new Date(`${payload.representativeDob}T00:00:00`);
    const issue = payload.cccdIssueDate ? new Date(`${payload.cccdIssueDate}T00:00:00`) : null;
    const provinceOk = CCCD_PROVINCE_CODES.has(cccd.slice(0, 3));
    const birthYear = dob.getFullYear();
    const genderDigit =
      birthYear >= 2000
        ? payload.representativeGender === 'MALE'
          ? '2'
          : '3'
        : payload.representativeGender === 'MALE'
          ? '0'
          : '1';
    const cccdMatch =
      /^\d{12}$/.test(cccd) &&
      provinceOk &&
      cccd[3] === genderDigit &&
      cccd.slice(4, 6) === String(birthYear % 100).padStart(2, '0');
    const issueOk =
      issue !== null &&
      !Number.isNaN(issue.getTime()) &&
      issue <= todayMidnight &&
      issue.getFullYear() - birthYear >= 14;
    if (!cccdMatch || !issueOk) {
      return {
        valid: false,
        error: i18n.t('sharedExtra.validator.cccdMismatch'),
      };
    }
    if (!VN_PHONE_REGEX.test(payload.contactPhone.trim())) {
      return { valid: false, error: i18n.t('sharedExtra.validator.invalidPhone') };
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.contactEmail.trim())) {
      return { valid: false, error: i18n.t('sharedExtra.validator.invalidEmail') };
    }
    if (!payload.otpVerificationToken) {
      return { valid: false, error: i18n.t('sharedExtra.validator.missingOtp') };
    }
    return { valid: true, error: null };
  }

  if (step === 2) {
    if (!isValidVietnamTaxCode(payload.taxCode)) {
      return { valid: false, error: i18n.t('sharedExtra.validator.invalidTaxCode') };
    }
    const licDate = payload.businessLicenseIssuedDate
      ? new Date(`${payload.businessLicenseIssuedDate}T00:00:00`)
      : null;
    if (
      payload.businessLicenseNumber.trim().length < 5 ||
      !licDate ||
      Number.isNaN(licDate.getTime()) ||
      licDate > todayMidnight ||
      licDate.getFullYear() < 1990
    ) {
      return { valid: false, error: i18n.t('sharedExtra.validator.invalidBusinessLicense') };
    }
    if (
      payload.venueName.trim().length < 3 ||
      payload.venueAddress.trim().length < 8 ||
      payload.district.trim().length < 2 ||
      payload.sportCodes.length === 0
    ) {
      return { valid: false, error: i18n.t('sharedExtra.validator.missingVenueDetails') };
    }
    const exp = payload.propertyExpiryDate ? new Date(`${payload.propertyExpiryDate}T00:00:00`) : null;
    const minValid = new Date(todayMidnight.getTime() + 180 * 86_400_000);
    if (payload.propertyDocumentNumber.trim().length < 4) {
      return { valid: false, error: i18n.t('sharedExtra.validator.missingPropertyDoc') };
    }
    if (payload.propertyRightType !== 'OWNERSHIP_CERT' && (!exp || exp < minValid)) {
      return {
        valid: false,
        error: i18n.t('sharedExtra.validator.leaseTooShort'),
      };
    }
    if (
      payload.pcccCertificateNumber.trim().length < 4 ||
      !payload.fireSafetyConfirmed ||
      !payload.sportSafetyConfirmed
    ) {
      return { valid: false, error: i18n.t('sharedExtra.validator.missingSafetyDocs') };
    }
    return { valid: true, error: null };
  }

  const bankNorm = normalizeVietnameseName(payload.bankAccountHolder);
  const repNorm = normalizeVietnameseName(payload.representativeFullName);
  const entityNorm = normalizeVietnameseName(payload.legalEntityName);
  if (!/^\d{6,19}$/.test(payload.bankAccountNumber.trim())) {
    return { valid: false, error: i18n.t('sharedExtra.validator.invalidBankAccount') };
  }
  const holderOk =
    bankNorm.split(' ').length >= 2 &&
    (payload.businessType === 'HOUSEHOLD_BUSINESS'
      ? bankNorm === repNorm || bankNorm === entityNorm || (repNorm.length >= 4 && bankNorm.includes(repNorm))
      : bankNorm === entityNorm ||
        bankNorm === repNorm ||
        (entityNorm.length >= 4 && bankNorm.includes(entityNorm)) ||
        (bankNorm.length >= 4 && entityNorm.includes(bankNorm)));
  if (!holderOk) {
    return {
      valid: false,
      error: i18n.t('sharedExtra.validator.bankHolderMismatch'),
    };
  }
  if (!payload.legalCommitmentsAccepted) {
    return { valid: false, error: i18n.t('sharedExtra.validator.missingCommitments') };
  }
  return { valid: true, error: null };
}

export function isBankHolderConsistent(
  businessType: LessorApplicationPayload['businessType'],
  legalEntityName: string,
  representativeFullName: string,
  bankAccountHolder: string
): boolean {
  const bankNorm = normalizeVietnameseName(bankAccountHolder);
  const repNorm = normalizeVietnameseName(representativeFullName);
  const entityNorm = normalizeVietnameseName(legalEntityName);
  if (bankNorm.split(' ').length < 2) return false;
  return businessType === 'HOUSEHOLD_BUSINESS'
    ? bankNorm === repNorm || bankNorm === entityNorm || (repNorm.length >= 4 && bankNorm.includes(repNorm))
    : bankNorm === entityNorm ||
        bankNorm === repNorm ||
        (entityNorm.length >= 4 && bankNorm.includes(entityNorm)) ||
        (bankNorm.length >= 4 && entityNorm.includes(bankNorm));
}

export function isCccdIdentityConsistent(
  cccdNumber: string,
  representativeDob: string,
  representativeGender: 'MALE' | 'FEMALE',
  cccdIssueDate: string,
  now = new Date()
): boolean {
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const cccd = cccdNumber.trim();
  if (!/^\d{12}$/.test(cccd) || !representativeDob) return false;
  const dob = new Date(`${representativeDob}T00:00:00`);
  if (Number.isNaN(dob.getTime())) return false;
  const provinceOk = CCCD_PROVINCE_CODES.has(cccd.slice(0, 3));
  const birthYear = dob.getFullYear();
  const genderDigit =
    birthYear >= 2000
      ? representativeGender === 'MALE'
        ? '2'
        : '3'
      : representativeGender === 'MALE'
        ? '0'
        : '1';
  const cccdMatch =
    provinceOk &&
    cccd[3] === genderDigit &&
    cccd.slice(4, 6) === String(birthYear % 100).padStart(2, '0');
  if (!cccdMatch) return false;
  if (!cccdIssueDate) return true;
  const issue = new Date(`${cccdIssueDate}T00:00:00`);
  return !Number.isNaN(issue.getTime()) && issue <= todayMidnight && issue.getFullYear() - birthYear >= 14;
}

export function computeInternalRiskSummary(payload: LessorApplicationPayload): {
  riskScore: number;
  flags: string;
} {
  const flags: string[] = [];
  let score = 0;
  const cityNorm = normalizeVietnameseName(payload.city);
  const taxPrefix = payload.taxCode.trim().slice(0, 2);
  if (cityNorm === 'HA NOI' && taxPrefix !== '01' && payload.taxCode.trim().length === 10) {
    score += 20;
    flags.push(`TAX_PROVINCE_PREFIX_DIFFERS(${taxPrefix} vs ${payload.city})`);
  } else if (
    (cityNorm.includes('HO CHI MINH') || cityNorm.includes('HCM')) &&
    taxPrefix !== '03' &&
    payload.taxCode.trim().length === 10
  ) {
    score += 20;
    flags.push(`TAX_PROVINCE_PREFIX_DIFFERS(${taxPrefix} vs ${payload.city})`);
  }
  const entityNorm = normalizeVietnameseName(payload.legalEntityName);
  if (
    payload.businessType === 'ENTERPRISE' &&
    !(
      entityNorm.includes('CONG TY') ||
      entityNorm.includes('TNHH') ||
      entityNorm.includes('CO PHAN') ||
      entityNorm.includes('DNTN')
    )
  ) {
    score += 25;
    flags.push('ENTERPRISE_MISSING_LEGAL_KEYWORD');
  }
  return {
    riskScore: Math.min(100, score),
    flags: flags.length > 0 ? flags.join('; ') : 'CLEAN',
  };
}
