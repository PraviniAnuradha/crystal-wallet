import {
  decodeQr,
  encodeQr,
  LOCK_POLICY,
  MAX_SINGLE_PAYMENT_PENCE,
  type CashbackOffer,
  type Transaction,
  type Wallet,
} from '@crystal/core';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { z } from 'zod';
import { audit } from '../lib/audit';
import { db, isEmulator, paths, REGION } from '../lib/firebase';
import { parse, requireKycApproved, requireRecentAuth, requireUser } from '../lib/guards';
import { assessRisk, buildPaymentTransaction, makeReference } from '../services/ledger';

const callOpts = { region: REGION, enforceAppCheck: !isEmulator, concurrency: 80 };

const payByQrSchema = z.object({
  qr: z.string().min(10).max(300),
  /** Needed when the QR has no fixed amount. */
  amountPence: z.number().int().positive().max(MAX_SINGLE_PAYMENT_PENCE).optional(),
  /** Client-generated UUID: retrying the same request can never pay twice. */
  idempotencyKey: z.string().uuid(),
  /** Set after the customer has seen and accepted a fraud warning. */
  acknowledgeRisk: z.boolean().default(false),
});

/**
 * Pay a merchant or person by QR code.
 *
 * Everything that matters is decided here, not on the device: payee, amount,
 * balance, cashback, category and fraud risk. The debit, the ledger entry and the
 * idempotency record are written in ONE Firestore transaction, so a payment is
 * either fully recorded or not at all.
 */
export const payByQr = onCall(callOpts, async (request) => {
  const { uid } = requireUser(request);
  const input = parse(payByQrSchema, request.data);
  await requireKycApproved(uid);

  const decoded = decodeQr(input.qr);
  if (!decoded.ok) {
    const messages = {
      not_crystal: 'This is not a Crystal Wallet payment code.',
      damaged: 'This code could not be read. Ask for a new one.',
      expired: 'This payment code has expired. Ask for a new one.',
      invalid: 'This payment code is not valid.',
    } as const;
    throw new HttpsError('invalid-argument', messages[decoded.reason], { reason: decoded.reason });
  }
  const qr = decoded.payload;
  const amountPence = qr.amountPence ?? input.amountPence;
  if (!amountPence) throw new HttpsError('invalid-argument', 'Enter an amount to pay.');
  if (qr.amountPence && input.amountPence && qr.amountPence !== input.amountPence) {
    throw new HttpsError('invalid-argument', 'The amount does not match the payment code.');
  }
  if (amountPence > LOCK_POLICY.scaThresholdPence) requireRecentAuth(request);

  // Payee details always come from our records, never from the QR text.
  const payee =
    qr.type === 'merchant'
      ? await db.doc(paths.merchant(qr.payeeId)).get()
      : await db.doc(paths.user(qr.payeeId)).get();
  if (!payee.exists) throw new HttpsError('not-found', 'We could not find who you are paying.');
  if (qr.type === 'person' && qr.payeeId === uid)
    throw new HttpsError('invalid-argument', 'You cannot pay yourself.');
  const payeeName = (payee.get('name') ?? payee.get('displayName') ?? 'Crystal user') as string;

  const [offersSnap, historySnap] = await Promise.all([
    db.collection(paths.offers(uid)).where('active', '==', true).get(),
    db.collection(paths.transactions(uid)).orderBy('createdAt', 'desc').limit(200).get(),
  ]);
  const offers = offersSnap.docs.map((d) => d.data() as CashbackOffer);
  const history = historySnap.docs.map((d) => d.data() as Transaction);

  return db.runTransaction(async (t) => {
    const idemRef = db.doc(paths.idempotency(uid, input.idempotencyKey));
    const walletRef = db.doc(paths.wallet(uid));
    const [idem, walletSnap] = await Promise.all([t.get(idemRef), t.get(walletRef)]);

    if (idem.exists) return idem.get('response'); // safe retry: same answer, no second debit

    const wallet = walletSnap.data() as Wallet | undefined;
    if (!wallet) throw new HttpsError('failed-precondition', 'Wallet not found.');
    if (wallet.frozen)
      throw new HttpsError('failed-precondition', 'Your wallet is frozen. Contact support.');
    if (wallet.balancePence < amountPence) {
      throw new HttpsError(
        'failed-precondition',
        'You do not have enough money for this payment.',
        {
          reason: 'insufficient_funds',
        },
      );
    }

    const createdAt = new Date().toISOString();
    const risk = assessRisk(
      { amountPence: -amountPence, merchantName: payeeName, createdAt },
      history,
      wallet.balancePence,
    );

    if (risk.level === 'high' && !input.acknowledgeRisk) {
      // Not an error: the app shows the reasons and lets the customer confirm or cancel.
      audit(uid, 'payment.blocked', { payee: qr.payeeId, amountPence, risk }, t);
      return { status: 'needs_confirmation', risk };
    }

    const txRef = db.collection(paths.transactions(uid)).doc();
    const payment = buildPaymentTransaction({
      uid,
      id: txRef.id,
      amountPence,
      merchantName: payeeName,
      merchantId: qr.payeeId,
      merchantCategory: payee.get('category'),
      description: qr.reference ? `QR PAYMENT ${qr.reference}` : 'QR PAYMENT',
      method: 'qr_payment',
      reference: makeReference('QR'),
      createdAt,
      offers,
      risk,
    });

    t.create(txRef, payment);
    t.update(walletRef, {
      balancePence: wallet.balancePence - amountPence,
      cashbackPence: wallet.cashbackPence + payment.cashbackPence,
      updatedAt: createdAt,
    });
    if (risk.level !== 'low') {
      t.create(db.collection(paths.riskEvents(uid)).doc(), {
        transactionId: txRef.id,
        ...risk,
        createdAt,
      });
    }

    const response = {
      status: 'paid' as const,
      transactionId: txRef.id,
      amountPence,
      cashbackPence: payment.cashbackPence,
      category: payment.category,
      balancePence: wallet.balancePence - amountPence,
    };
    t.create(idemRef, { response, createdAt, expiresAt: new Date(Date.now() + 86_400_000) });
    audit(uid, 'payment.qr', { transactionId: txRef.id, amountPence, risk: risk.level }, t);
    return response;
  });
});

/** Create a QR code for someone to pay the caller. */
export const createPaymentRequest = onCall(callOpts, async (request) => {
  const { uid } = requireUser(request);
  await requireKycApproved(uid);
  const { amountPence, reference } = parse(
    z.object({
      amountPence: z.number().int().positive().max(MAX_SINGLE_PAYMENT_PENCE).nullable(),
      reference: z
        .string()
        .trim()
        .max(18)
        .regex(/^[A-Za-z0-9 _-]*$/)
        .default(''),
    }),
    request.data,
  );
  const expiresAt = Math.floor(Date.now() / 1000) + 15 * 60;
  return {
    qr: encodeQr({ type: 'person', payeeId: uid, amountPence, reference, expiresAt }),
    expiresAt,
  };
});

/** Simulated card top-up (a real build would use a PSP such as Stripe or Checkout.com). */
export const topUp = onCall(callOpts, async (request) => {
  const { uid } = requireUser(request);
  const { amountPence, idempotencyKey } = parse(
    z.object({
      amountPence: z.number().int().min(500).max(50_000),
      idempotencyKey: z.string().uuid(),
    }),
    request.data,
  );
  await requireKycApproved(uid);
  requireRecentAuth(request);

  return db.runTransaction(async (t) => {
    const idemRef = db.doc(paths.idempotency(uid, idempotencyKey));
    const walletRef = db.doc(paths.wallet(uid));
    const [idem, wallet] = await Promise.all([t.get(idemRef), t.get(walletRef)]);
    if (idem.exists) return idem.get('response');

    const createdAt = new Date().toISOString();
    const txRef = db.collection(paths.transactions(uid)).doc();
    const entry: Transaction = {
      id: txRef.id,
      uid,
      amountPence,
      merchantName: 'Top-up from debit card',
      description: 'TOP UP',
      method: 'top_up',
      category: 'transfers',
      categorySource: 'system',
      cashbackPence: 0,
      reference: makeReference('TU'),
      createdAt,
    };
    const balancePence = (wallet.get('balancePence') as number) + amountPence;
    t.create(txRef, entry);
    t.update(walletRef, { balancePence, updatedAt: createdAt });
    const response = { status: 'ok', transactionId: txRef.id, balancePence };
    t.create(idemRef, { response, createdAt, expiresAt: new Date(Date.now() + 86_400_000) });
    audit(uid, 'wallet.top_up', { amountPence, transactionId: txRef.id }, t);
    return response;
  });
});

/** Move earned cashback into the spendable balance. */
export const moveCashback = onCall(callOpts, async (request) => {
  const { uid } = requireUser(request);
  await requireKycApproved(uid);
  return db.runTransaction(async (t) => {
    const walletRef = db.doc(paths.wallet(uid));
    const wallet = (await t.get(walletRef)).data() as Wallet;
    if (wallet.cashbackPence <= 0) return { movedPence: 0, balancePence: wallet.balancePence };
    const createdAt = new Date().toISOString();
    const txRef = db.collection(paths.transactions(uid)).doc();
    t.create(txRef, {
      id: txRef.id,
      uid,
      amountPence: wallet.cashbackPence,
      merchantName: 'Cashback moved to balance',
      description: 'CASHBACK',
      method: 'cashback',
      category: 'income',
      categorySource: 'system',
      cashbackPence: 0,
      reference: makeReference('CB'),
      createdAt,
    } satisfies Transaction);
    const balancePence = wallet.balancePence + wallet.cashbackPence;
    t.update(walletRef, { balancePence, cashbackPence: 0, updatedAt: createdAt });
    audit(uid, 'cashback.moved', { amountPence: wallet.cashbackPence }, t);
    return { movedPence: wallet.cashbackPence, balancePence };
  });
});
