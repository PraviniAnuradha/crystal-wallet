import { z } from 'zod';

/**
 * Account password rules, following NCSC guidance (length over complexity,
 * block common passwords, no forced periodic changes).
 */
export const PASSWORD_MIN = 12;

const BLOCKED = [
  'password',
  'qwerty',
  'letmein',
  'welcome',
  'crystal',
  'wallet',
  'iloveyou',
  '123456',
];

export function passwordProblem(password: string, email = ''): string | null {
  if (password.length < PASSWORD_MIN)
    return `Use at least ${PASSWORD_MIN} characters. Three random words work well.`;
  if (password.length > 128) return 'Use 128 characters or fewer.';
  const lower = password.toLowerCase();
  if (BLOCKED.some((w) => lower.includes(w))) return 'Avoid common words such as "password".';
  const local = email.split('@')[0]?.toLowerCase();
  if (local && local.length >= 4 && lower.includes(local))
    return 'Do not include your email address.';
  return null;
}

export const signUpSchema = z
  .object({
    displayName: z.string().trim().min(1, 'Enter your name').max(60),
    email: z.string().trim().toLowerCase().email('Enter an email address like name@example.co.uk'),
    password: z.string(),
    acceptTerms: z.literal(true, {
      errorMap: () => ({ message: 'You must accept the terms to continue' }),
    }),
    marketingConsent: z.boolean().default(false),
  })
  .superRefine((v, ctx) => {
    const problem = passwordProblem(v.password, v.email);
    if (problem) ctx.addIssue({ code: 'custom', path: ['password'], message: problem });
  });

export const signInSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address'),
  password: z.string().min(1, 'Enter your password'),
});

/** Firebase Auth error codes mapped to calm, non-revealing messages (no user enumeration). */
export function authErrorMessage(code: string): string {
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
    case 'auth/invalid-email':
      return 'The email or password is not right. Check them and try again.';
    case 'auth/too-many-requests':
      return 'Too many attempts. For your security, wait a few minutes and try again.';
    case 'auth/email-already-in-use':
      return 'If that email can be used, we have sent next steps to it.';
    case 'auth/network-request-failed':
      return 'You appear to be offline. Check your connection and try again.';
    case 'auth/multi-factor-auth-required':
      return 'Enter the code we sent to your phone.';
    default:
      return 'Something went wrong. Please try again.';
  }
}
