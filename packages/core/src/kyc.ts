import { z } from 'zod';

/**
 * UK KYC (Know Your Customer) validation, shared by client and server.
 *
 * The UK Money Laundering Regulations 2017 require identity verification before an
 * e-money account can be used. We collect the minimum needed (UK GDPR data
 * minimisation): legal name, date of birth, UK residential address, one photo ID
 * and a selfie for a liveness/face-match check.
 */

/** UK postcode format (covers all current formats, including GIR 0AA). */
export const UK_POSTCODE = /^(GIR ?0AA|[A-PR-UWYZ][A-HK-Y]?\d[A-Z\d]? ?\d[ABD-HJLNP-UW-Z]{2})$/i;

export function normalisePostcode(input: string): string {
  const compact = input.replace(/\s+/g, '').toUpperCase();
  return compact.length > 3 ? `${compact.slice(0, -3)} ${compact.slice(-3)}` : compact;
}

export function ageOn(dateOfBirth: string, today: Date): number {
  const [y, m, d] = dateOfBirth.split('-').map(Number) as [number, number, number];
  let age = today.getUTCFullYear() - y;
  const beforeBirthday =
    today.getUTCMonth() + 1 < m || (today.getUTCMonth() + 1 === m && today.getUTCDate() < d);
  if (beforeBirthday) age -= 1;
  return age;
}

const name = z
  .string()
  .trim()
  .min(1, 'Enter your name as it appears on your ID')
  .max(60)
  .regex(/^[\p{L}][\p{L}' .-]*$/u, 'Use letters, spaces, hyphens or apostrophes only');

export const personalDetailsSchema = (today = new Date()) =>
  z.object({
    legalFirstName: name,
    legalLastName: name,
    dateOfBirth: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter a real date of birth')
      .refine((v) => !Number.isNaN(Date.parse(v)), 'Enter a real date of birth')
      .refine((v) => ageOn(v, today) >= 18, 'You must be 18 or over to open an account')
      .refine((v) => ageOn(v, today) <= 120, 'Enter a real date of birth'),
  });

export const ukAddressSchema = z.object({
  line1: z.string().trim().min(1, 'Enter the first line of your address').max(80),
  line2: z.string().trim().max(80).optional(),
  town: z.string().trim().min(1, 'Enter your town or city').max(60),
  postcode: z
    .string()
    .trim()
    .refine((v) => UK_POSTCODE.test(v.replace(/\s+/g, ' ')), 'Enter a real UK postcode')
    .transform(normalisePostcode),
});

export const kycSubmissionSchema = (today = new Date()) =>
  personalDetailsSchema(today).extend({
    address: ukAddressSchema,
    documentType: z.enum(['passport', 'driving_licence', 'brp']),
    documentPath: z.string().regex(/^kyc\/[\w-]+\/document-[\w.-]+$/, 'Upload a photo of your ID'),
    selfiePath: z.string().regex(/^kyc\/[\w-]+\/selfie-[\w.-]+$/, 'Take a selfie'),
  });

export const KYC_STEPS = ['details', 'address', 'document', 'selfie', 'review'] as const;
export type KycStep = (typeof KYC_STEPS)[number];

export const DOCUMENT_LABELS = {
  passport: 'Passport',
  driving_licence: 'UK photocard driving licence',
  brp: 'Biometric residence permit',
} as const;
