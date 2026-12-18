import type { Transaction, Wallet } from '@crystal/core';
import { defineSecret } from 'firebase-functions/params';
import { onRequest } from 'firebase-functions/v2/https';
import { z } from 'zod';
import { audit } from '../lib/audit';
import { db, paths, REGION } from '../lib/firebase';
import { verifySignature } from '../lib/signature';
import { assessRisk, buildPaymentTransaction } from '../services/ledger';

const CARD_WEBHOOK_SECRET = defineSecret('CARD_WEBHOOK_SECRET');

const cardEventSchema = z.object({
  eventId: z.string().min(1).max(100),
  uid: z.string().min(1).max(128),
  amountPence: z.number().int().positive(),
  merchantName: z.string().min(1).max(100),
  merchantCategoryCode: z
    .string()
    .regex(/^\d{4}$/)
    .optional(),
  method: z.enum(['contactless', 'online_card', 'direct_debit']),
  occurredAt: z.string().datetime(),
});

/**
 * Card processor webhook (simulated). Card payments made outside the app arrive
 * here, are verified, categorised by the ML model, risk-scored and written to the
 * ledger exactly once (`eventId` is the document id).
 */
export const cardWebhook = onRequest(
  { region: REGION, secrets: [CARD_WEBHOOK_SECRET], cors: false },
  async (req, res) => {
    if (req.method !== 'POST') {
      res.status(405).send('Method not allowed');
      return;
    }
    const raw = req.rawBody?.toString('utf8') ?? '';
    if (
      !verifySignature(
        raw,
        req.header('crystal-signature'),
        CARD_WEBHOOK_SECRET.value(),
        Date.now() / 1000,
      )
    ) {
      res.status(401).send('Invalid signature');
      return;
    }
    const parsed = cardEventSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).send('Invalid event');
      return;
    }
    const e = parsed.data;

    const history = (
      await db.collection(paths.transactions(e.uid)).orderBy('createdAt', 'desc').limit(200).get()
    ).docs.map((d) => d.data() as Transaction);

    await db.runTransaction(async (t) => {
      const txRef = db.doc(paths.transaction(e.uid, `card_${e.eventId}`));
      const walletRef = db.doc(paths.wallet(e.uid));
      const [existing, walletSnap] = await Promise.all([t.get(txRef), t.get(walletRef)]);
      if (existing.exists) return; // duplicate delivery
      const wallet = walletSnap.data() as Wallet;

      const risk = assessRisk(
        { amountPence: -e.amountPence, merchantName: e.merchantName, createdAt: e.occurredAt },
        history,
        wallet.balancePence,
      );
      const payment = buildPaymentTransaction({
        uid: e.uid,
        id: txRef.id,
        amountPence: e.amountPence,
        merchantName: e.merchantName,
        description: e.method === 'direct_debit' ? 'DIRECT DEBIT' : 'CARD PAYMENT',
        method: e.method,
        reference: e.eventId,
        createdAt: e.occurredAt,
        offers: [],
        risk,
      });
      t.create(txRef, payment);
      t.update(walletRef, {
        balancePence: wallet.balancePence - e.amountPence,
        updatedAt: new Date().toISOString(),
      });
      if (risk.level !== 'low') {
        t.create(db.collection(paths.riskEvents(e.uid)).doc(), {
          transactionId: txRef.id,
          ...risk,
          createdAt: e.occurredAt,
        });
      }
      audit(
        e.uid,
        'card.ingested',
        { transactionId: txRef.id, category: payment.category, risk: risk.level },
        t,
      );
    });

    res.status(200).json({ received: true });
  },
);
