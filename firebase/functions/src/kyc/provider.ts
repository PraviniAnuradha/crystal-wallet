import type { KycSubmission } from '@crystal/core';

/**
 * KYC provider abstraction.
 *
 * The app talks to this interface only. `MockKycProvider` lets the whole flow run
 * locally and in demos. A real provider (Onfido, Veriff, Yoti, etc.) is added by
 * implementing `verify()` and selecting it with the KYC_PROVIDER environment variable.
 * No other code changes are needed.
 */
export type KycDecision = 'approved' | 'manual_review' | 'rejected';

export interface KycCheckResult {
  decision: KycDecision;
  /** Provider's own reference, stored for audit and disputes. */
  providerReference: string;
  /** Machine-readable reasons, shown to the customer in plain English by the app. */
  reasons: string[];
  checks: {
    document: 'clear' | 'consider' | 'fail';
    faceMatch: 'clear' | 'consider' | 'fail';
    liveness: 'clear' | 'consider' | 'fail';
    sanctionsPep: 'clear' | 'consider' | 'fail';
  };
}

export interface KycProvider {
  readonly name: string;
  verify(uid: string, submission: KycSubmission): Promise<KycCheckResult>;
}

/**
 * Deterministic sandbox. Outcome is chosen by the last name, so testers can reach
 * every branch:
 *   "Review…" → manual_review   "Reject…" → rejected   anything else → approved
 */
export class MockKycProvider implements KycProvider {
  readonly name = 'mock';

  async verify(uid: string, s: KycSubmission): Promise<KycCheckResult> {
    const last = s.legalLastName.toLowerCase();
    const ref = `mock_${uid.slice(0, 8)}_${Date.now().toString(36)}`;
    if (last.startsWith('reject')) {
      return {
        decision: 'rejected',
        providerReference: ref,
        reasons: ['document_unreadable'],
        checks: { document: 'fail', faceMatch: 'clear', liveness: 'clear', sanctionsPep: 'clear' },
      };
    }
    if (last.startsWith('review')) {
      return {
        decision: 'manual_review',
        providerReference: ref,
        reasons: ['sanctions_possible_match'],
        checks: {
          document: 'clear',
          faceMatch: 'clear',
          liveness: 'clear',
          sanctionsPep: 'consider',
        },
      };
    }
    return {
      decision: 'approved',
      providerReference: ref,
      reasons: [],
      checks: { document: 'clear', faceMatch: 'clear', liveness: 'clear', sanctionsPep: 'clear' },
    };
  }
}

/** Skeleton showing where a real provider plugs in. Not used unless configured. */
export class OnfidoKycProvider implements KycProvider {
  readonly name = 'onfido';

  constructor(private readonly apiToken: string) {}

  async verify(): Promise<KycCheckResult> {
    // 1. POST /applicants with name, DOB, address
    // 2. Upload document + live photo (streamed from Cloud Storage)
    // 3. POST /workflow_runs; the final decision arrives later by webhook
    //    (see handlers/kyc.ts → kycWebhook), so return manual_review for now.
    if (!this.apiToken) throw new Error('ONFIDO_API_TOKEN is not configured');
    throw new Error('Onfido integration not enabled in this build');
  }
}

export function getKycProvider(): KycProvider {
  switch (process.env.KYC_PROVIDER ?? 'mock') {
    case 'onfido':
      return new OnfidoKycProvider(process.env.ONFIDO_API_TOKEN ?? '');
    default:
      return new MockKycProvider();
  }
}
