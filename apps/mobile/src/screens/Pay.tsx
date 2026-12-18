import { decodeQr, formatGBP, LOCK_POLICY, parseGBP, type RiskAssessment } from '@crystal/core';
import { uuid, WalletError } from '@crystal/client';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { useRef, useState } from 'react';
import { Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { useWallet } from '../state';
import { useTheme } from '../theme';
import {
  Body,
  Button,
  Callout,
  Card,
  ErrorBox,
  Field,
  H1,
  H2,
  PasscodeField,
  Screen,
  Segmented,
} from '../ui';

type Stage =
  | { kind: 'scan' }
  | { kind: 'confirm'; qr: string; fixed: number | null; key: string }
  | { kind: 'passcode'; qr: string; amount: number; key: string; ack: boolean }
  | { kind: 'risk'; qr: string; amount: number; key: string; risk: RiskAssessment }
  | { kind: 'done'; amount: number; cashback: number; balance: number };

export function PayScreen() {
  const [tab, setTab] = useState<'scan' | 'request'>('scan');
  return (
    <Screen>
      <H1>QR payments</H1>
      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: 'scan', label: 'Scan to pay' },
          { value: 'request', label: 'Get paid' },
        ]}
      />
      {tab === 'scan' ? <Scan /> : <Request />}
    </Screen>
  );
}

function Scan() {
  const { api, lock, user } = useWallet();
  const t = useTheme();
  const [permission, requestPermission] = useCameraPermissions();
  const [stage, setStage] = useState<Stage>({ kind: 'scan' });
  const [amount, setAmount] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const handled = useRef(false);

  const onCode = (raw: string) => {
    if (handled.current) return;
    const d = decodeQr(raw);
    if (!d.ok)
      return setError(
        {
          not_crystal: 'This is not a Crystal Wallet payment code.',
          damaged: 'This code could not be read.',
          expired: 'This payment code has expired.',
          invalid: 'This payment code is not valid.',
        }[d.reason],
      );
    handled.current = true;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setError(null);
    setStage({ kind: 'confirm', qr: raw, fixed: d.payload.amountPence, key: uuid() });
  };

  const reset = () => {
    handled.current = false;
    setAmount('');
    setStage({ kind: 'scan' });
  };

  const pay = async (qr: string, amt: number, key: string, ack = false) => {
    setBusy(true);
    setError(null);
    try {
      const r = await api.payByQr({
        qr,
        amountPence: amt,
        idempotencyKey: key,
        acknowledgeRisk: ack,
      });
      if (r.status === 'needs_confirmation') {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        setStage({ kind: 'risk', qr, amount: amt, key, risk: r.risk });
      } else {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setStage({
          kind: 'done',
          amount: r.amountPence,
          cashback: r.cashbackPence,
          balance: r.balancePence,
        });
      }
    } catch (e) {
      setError(
        e instanceof WalletError
          ? e.message
          : 'The payment did not go through. You have not been charged.',
      );
    } finally {
      setBusy(false);
    }
  };

  /** Strong Customer Authentication for larger payments: biometrics, else passcode. */
  const authorise = async (qr: string, amt: number, key: string, ack = false) => {
    if (amt <= LOCK_POLICY.scaThresholdPence || !user) return pay(qr, amt, key, ack);
    if (await lock.unlockWithBiometrics(user.uid)) {
      await api.auth.refreshSession();
      return pay(qr, amt, key, ack);
    }
    setStage({ kind: 'passcode', qr, amount: amt, key, ack });
  };

  if (stage.kind === 'done') {
    return (
      <Card>
        <H2>Payment sent</H2>
        <Body>
          You paid {formatGBP(stage.amount)} and earned {formatGBP(stage.cashback)} cashback.
        </Body>
        <Body muted>New balance {formatGBP(stage.balance)}</Body>
        <Button title="Pay someone else" onPress={reset} />
      </Card>
    );
  }
  if (stage.kind === 'risk') {
    return (
      <Card>
        <Callout tone="warn">
          <Text
            accessibilityRole="alert"
            style={{ color: t.warn, fontWeight: '700', fontSize: 18 }}
          >
            Stop and check this payment
          </Text>
          <Body>We think this could be a scam because:</Body>
          {stage.risk.reasons.map((r) => (
            <Body key={r}>• {r}</Body>
          ))}
          <Body>A real company will never pressure you to pay quickly or with gift cards.</Body>
        </Callout>
        <Button title="Cancel payment" onPress={reset} />
        <Button
          title="I trust this payee, pay anyway"
          variant="danger"
          busy={busy}
          onPress={() => authorise(stage.qr, stage.amount, stage.key, true)}
        />
      </Card>
    );
  }
  if (stage.kind === 'passcode') {
    return (
      <Card>
        <H2>Approve {formatGBP(stage.amount)}</H2>
        <ErrorBox message={error} />
        <PasscodeField
          label="Enter your passcode"
          value={code}
          onChange={setCode}
          autoFocus
          onComplete={async (v) => {
            setCode('');
            const r = await lock.unlockWithPasscode(user!.uid, v);
            if (r.kind === 'unlocked') {
              await api.auth.refreshSession();
              await pay(stage.qr, stage.amount, stage.key, stage.ack);
            } else setError('That passcode is not right.');
          }}
        />
        <Button title="Cancel" variant="ghost" onPress={reset} />
      </Card>
    );
  }
  if (stage.kind === 'confirm') {
    const final = stage.fixed ?? parseGBP(amount);
    return (
      <Card>
        <ErrorBox message={error} />
        <Body muted>Crystal payment code recognised</Body>
        {stage.fixed ? (
          <Text style={{ fontSize: 40, fontWeight: '700', color: t.ink }}>
            {formatGBP(stage.fixed)}
          </Text>
        ) : (
          <Field
            label="How much are you paying?"
            hint="In pounds, for example 12.50"
            keyboardType="decimal-pad"
            value={amount}
            onChangeText={setAmount}
            autoFocus
          />
        )}
        <Callout tone="cashback">
          <Text style={{ color: t.cashback, fontWeight: '600' }}>
            You earn at least 1% cashback on QR payments.
          </Text>
        </Callout>
        <Button
          title={final ? `Pay ${formatGBP(final)}` : 'Pay'}
          disabled={!final}
          busy={busy}
          onPress={() => final && authorise(stage.qr, final, stage.key)}
        />
        <Button title="Cancel" variant="ghost" onPress={reset} />
      </Card>
    );
  }

  return (
    <>
      <ErrorBox message={error} />
      <Card style={{ padding: 0, overflow: 'hidden' }}>
        {permission?.granted ? (
          <CameraView
            style={{ height: 320 }}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={({ data }) => onCode(data)}
            accessibilityLabel="Camera viewfinder. Point it at a payment QR code"
          />
        ) : (
          <View
            style={{
              height: 240,
              alignItems: 'center',
              justifyContent: 'center',
              gap: 12,
              padding: 20,
              backgroundColor: t.hero,
            }}
          >
            <Text style={{ color: '#fff', textAlign: 'center' }}>
              Allow camera access to scan payment codes.
            </Text>
            <Button title="Allow camera" onPress={requestPermission} />
          </View>
        )}
      </Card>
      <Body muted>
        You will always see the amount and confirm before any money leaves your account.
      </Body>
      {api.sampleMerchantCodes().map((s) => (
        <Button key={s.label} title={s.label} variant="secondary" onPress={() => onCode(s.qr)} />
      ))}
    </>
  );
}

function Request() {
  const { api } = useWallet();
  const [amount, setAmount] = useState('');
  const [reference, setReference] = useState('');
  const [qr, setQr] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  return (
    <Card>
      <Field
        label="Amount (optional)"
        hint="Leave empty to let the payer choose"
        keyboardType="decimal-pad"
        value={amount}
        onChangeText={setAmount}
      />
      <Field
        label="Reference (optional)"
        maxLength={18}
        value={reference}
        onChangeText={(v) => setReference(v.replace(/[^A-Za-z0-9 _-]/g, ''))}
      />
      <ErrorBox message={error} />
      <Button
        title="Create code"
        onPress={async () => {
          const pence = amount.trim() ? parseGBP(amount) : null;
          if (amount.trim() && !pence) return setError('Enter an amount like 12.50');
          setError(null);
          setQr((await api.createPaymentRequest(pence, reference.trim())).qr);
        }}
      />
      {qr ? (
        <View
          style={{
            alignItems: 'center',
            gap: 8,
            padding: 16,
            backgroundColor: '#fff',
            borderRadius: 12,
          }}
          accessible
          accessibilityLabel="Your payment QR code. Show it to the person paying you."
        >
          <QRCode value={qr} size={240} color="#0E1A2B" backgroundColor="#FFFFFF" ecl="M" />
          <Text style={{ color: '#4A5568' }}>Expires in 15 minutes</Text>
        </View>
      ) : null}
    </Card>
  );
}
