import { beforeEach, describe, expect, it } from 'vitest';
import {
  AppLockService,
  DEMO_EMAIL,
  DEMO_PASSWORD,
  DemoWalletApi,
  deriveInsights,
  MemoryStorage,
  uuid,
  type WalletSnapshot,
} from '../src';

describe('AppLockService', () => {
  let now = 0;
  let lock: AppLockService;
  beforeEach(() => {
    now = 1_000_000;
    lock = new AppLockService(new MemoryStorage(), null, () => now);
  });

  it('stores a hash, not the passcode, and unlocks with the right code', async () => {
    await lock.setPasscode('u1', '482917');
    expect(await lock.hasPasscode('u1')).toBe(true);
    expect(await lock.unlockWithPasscode('u1', '482917')).toEqual({ kind: 'unlocked' });
  });

  it('refuses weak passcodes', async () => {
    await expect(lock.setPasscode('u1', '123456')).rejects.toThrow('sequence');
  });

  it('enforces delays and signs out after five wrong attempts', async () => {
    await lock.setPasscode('u1', '482917');
    const results = [];
    for (let i = 0; i < 5; i++) {
      const r = await lock.unlockWithPasscode('u1', '000001');
      results.push(r.kind);
      if (r.kind === 'retry') now += r.waitMs;
    }
    expect(results).toEqual(['retry', 'retry', 'retry', 'retry', 'signed_out']);
    expect(await lock.hasPasscode('u1')).toBe(false);
  });

  it('blocks attempts during the wait period', async () => {
    await lock.setPasscode('u1', '482917');
    for (let i = 0; i < 3; i++) await lock.unlockWithPasscode('u1', '000001');
    expect((await lock.unlockWithPasscode('u1', '482917')).kind).toBe('wait');
  });

  it('auto-locks after five minutes idle', () => {
    lock.touch();
    now += 4 * 60_000;
    expect(lock.shouldLock()).toBe(false);
    now += 60_000;
    expect(lock.shouldLock()).toBe(true);
  });
}, 30_000);

describe('DemoWalletApi', () => {
  const latest = (api: DemoWalletApi) => {
    let snap!: WalletSnapshot;
    api.subscribe((s) => (snap = s))();
    return snap;
  };

  it('signs in and exposes data', async () => {
    const api = new DemoWalletApi(new Date('2026-12-18T12:00:00Z'));
    await expect(api.auth.signIn(DEMO_EMAIL, 'wrong')).rejects.toThrow('not right');
    await api.auth.signIn(DEMO_EMAIL, DEMO_PASSWORD);
    expect(latest(api).transactions.length).toBeGreaterThan(50);
  });

  it('blocks money movement until KYC is approved', async () => {
    const api = new DemoWalletApi();
    await api.auth.signUp({
      displayName: 'Sam',
      email: 'sam@example.co.uk',
      password: 'granite-otter-lantern',
      marketingConsent: false,
    });
    await expect(api.topUp(1000, uuid())).rejects.toThrow('verifying your identity');
    const result = await api.submitKyc(
      {
        legalFirstName: 'Sam',
        legalLastName: 'Taylor',
        dateOfBirth: '1995-04-02',
        address: { line1: '1 Union St', town: 'Aberdeen', postcode: 'AB11 6BA' },
        documentType: 'passport',
      },
      { data: 'x', contentType: 'image/jpeg' },
      { data: 'x', contentType: 'image/jpeg' },
    );
    expect(result.status).toBe('approved');
    await expect(api.topUp(1000, uuid())).resolves.toMatchObject({ balancePence: 1000 });
  }, 10_000);

  it('pays by QR once per idempotency key and warns on risky payments', async () => {
    const api = new DemoWalletApi();
    await api.auth.signIn(DEMO_EMAIL, DEMO_PASSWORD);
    const [coffee, , giftCards] = api.sampleMerchantCodes();
    const key = uuid();
    const before = latest(api).wallet!.balancePence;
    await api.payByQr({ qr: coffee!.qr, idempotencyKey: key });
    await api.payByQr({ qr: coffee!.qr, idempotencyKey: key });
    expect(latest(api).wallet!.balancePence).toBe(before - 480);

    const risky = await api.payByQr({ qr: giftCards!.qr, idempotencyKey: uuid() });
    expect(risky.status).toBe('needs_confirmation');
  });

  it('splits a payment without changing the original transaction', async () => {
    const api = new DemoWalletApi(new Date('2026-12-18T12:00:00Z'));
    await api.auth.signIn(DEMO_EMAIL, DEMO_PASSWORD);
    const tx = latest(api).transactions.find((t) => t.amountPence === -8430)!;
    const original = structuredClone(tx);

    await expect(
      api.saveAllocation(
        tx.id,
        [{ id: 'a', label: '', category: 'clothing', amountPence: 100 }],
        0,
      ),
    ).rejects.toThrow('add up');
    await api.saveAllocation(
      tx.id,
      [
        { id: 'a', label: 'Food', category: 'groceries', amountPence: 5130 },
        { id: 'b', label: 'Jumper', category: 'clothing', amountPence: 2500 },
        { id: 'c', label: 'Medicine', category: 'health', amountPence: 800 },
      ],
      0,
    );
    const after = latest(api);
    expect(after.transactions.find((t) => t.id === tx.id)).toEqual(original);
    expect(after.allocations.get(tx.id)?.version).toBe(1);
    await expect(api.saveAllocation(tx.id, after.allocations.get(tx.id)!.items, 0)).rejects.toThrow(
      'another device',
    );

    const insights = deriveInsights(after, new Date('2026-12-18T12:00:00Z'));
    expect(insights.current?.byCategory.health).toBeGreaterThanOrEqual(800);
  });
});
