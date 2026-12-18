import {
  DOCUMENT_LABELS,
  KYC_STEPS,
  kycSubmissionSchema,
  normalisePostcode,
  type KycStep,
} from '@crystal/core';
import { WalletError, type KycDetails } from '@crystal/client';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { ActivityIndicator, Image, Pressable, Text, View } from 'react-native';
import { useWallet } from '../state';
import { useTheme } from '../theme';
import { Body, Button, Callout, ErrorBox, Field, H1, H2, Screen } from '../ui';

type Photo = { uri: string; mimeType: string };
type DocType = KycDetails['documentType'];

export function KycScreen() {
  const { api, snapshot, signOut } = useWallet();
  const t = useTheme();
  const status = snapshot.profile?.kycStatus ?? 'not_started';
  const [started, setStarted] = useState(false);
  const [step, setStep] = useState<KycStep>('details');
  const [d, setD] = useState({
    first: '',
    last: '',
    day: '',
    month: '',
    year: '',
    line1: '',
    line2: '',
    town: '',
    postcode: '',
    doc: 'passport' as DocType,
  });
  const [docPhoto, setDocPhoto] = useState<Photo | null>(null);
  const [selfie, setSelfie] = useState<Photo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const idx = KYC_STEPS.indexOf(step);

  const details: KycDetails = {
    legalFirstName: d.first,
    legalLastName: d.last,
    dateOfBirth: `${d.year.padStart(4, '0')}-${d.month.padStart(2, '0')}-${d.day.padStart(2, '0')}`,
    address: { line1: d.line1, line2: d.line2 || undefined, town: d.town, postcode: d.postcode },
    documentType: d.doc,
  };

  const take = async (front: boolean) => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) return setError('Allow camera access in Settings to take a photo.');
    const r = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      quality: 0.7,
      cameraType: front ? ImagePicker.CameraType.front : ImagePicker.CameraType.back,
      exif: false,
    });
    if (r.canceled || !r.assets[0]) return;
    const a = r.assets[0];
    const photo = { uri: a.uri, mimeType: a.mimeType ?? 'image/jpeg' };
    if (front) setSelfie(photo);
    else setDocPhoto(photo);
  };

  const next = async () => {
    const full = kycSubmissionSchema().safeParse({
      ...details,
      documentPath: 'kyc/x/document-x',
      selfiePath: 'kyc/x/selfie-x',
    });
    const issues = full.success ? [] : full.error.issues;
    const first = (keys: string[]) => issues.find((i) => keys.includes(String(i.path[0])))?.message;
    const problem =
      step === 'details'
        ? first(['legalFirstName', 'legalLastName', 'dateOfBirth'])
        : step === 'address'
          ? first(['address'])
          : step === 'document'
            ? docPhoto
              ? undefined
              : 'Take a photo of your ID'
            : step === 'selfie'
              ? selfie
                ? undefined
                : 'Take a selfie'
              : undefined;
    setError(problem ?? null);
    if (problem) return;
    if (step === 'address') setD({ ...d, postcode: normalisePostcode(d.postcode) });
    if (step !== 'review') return setStep(KYC_STEPS[idx + 1]!);
    setBusy(true);
    try {
      await api.submitKyc(
        details,
        { data: docPhoto!.uri, contentType: docPhoto!.mimeType },
        { data: selfie!.uri, contentType: selfie!.mimeType },
      );
    } catch (e) {
      setError(e instanceof WalletError ? e.message : 'We could not send your details. Try again.');
    } finally {
      setBusy(false);
    }
  };

  if (status === 'pending' || busy) {
    return (
      <Screen>
        <H1>Checking your identity</H1>
        <ActivityIndicator size="large" color={t.accent} />
        <Body accessibilityLiveRegion="polite">This usually takes less than a minute.</Body>
      </Screen>
    );
  }
  if (status === 'manual_review') {
    return (
      <Screen>
        <H1>We need a little longer</H1>
        <Body>
          Our team needs to check a few details by hand. This normally takes up to 1 working day.
        </Body>
        <Button title="Sign out" variant="ghost" onPress={signOut} />
      </Screen>
    );
  }
  if (status === 'rejected') {
    return (
      <Screen>
        <H1>We could not verify your identity</H1>
        <Body>
          The photo of your ID was not clear enough. Try again in good light with all four corners
          visible.
        </Body>
        <Button
          title="Try again"
          onPress={() => {
            setStarted(true);
            setStep('document');
          }}
        />
        <Button title="Sign out" variant="ghost" onPress={signOut} />
      </Screen>
    );
  }
  if (!started) {
    return (
      <Screen>
        <H1>Verify your identity</H1>
        <Body>
          By law, we need to confirm who you are before you can add money or make payments. It takes
          about 3 minutes.
        </Body>
        <Callout>
          <Body>
            You will need a passport, UK photocard driving licence or biometric residence permit,
            and your UK address.
          </Body>
        </Callout>
        <Button title="Start" onPress={() => setStarted(true)} />
        {api.mode === 'demo' ? (
          <Body muted>
            Demo tip: a last name starting “Review” goes to manual review; “Reject” fails.
          </Body>
        ) : null}
        <Button title="Sign out" variant="ghost" onPress={signOut} />
      </Screen>
    );
  }

  const photoBox = (photo: Photo | null, label: string, front: boolean) => (
    <Pressable
      onPress={() => take(front)}
      accessibilityRole="button"
      accessibilityLabel={photo ? `${label} added. Take again` : `Take ${label}`}
      style={{
        minHeight: 160,
        borderWidth: 2,
        borderStyle: 'dashed',
        borderColor: t.muted,
        borderRadius: 14,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
      }}
    >
      {photo ? (
        <Image
          source={{ uri: photo.uri }}
          style={{ width: '100%', height: 200 }}
          resizeMode="cover"
          accessibilityIgnoresInvertColors
        />
      ) : (
        <Text style={{ color: t.accent, fontWeight: '600', fontSize: 16 }}>Take {label}</Text>
      )}
    </Pressable>
  );

  return (
    <Screen>
      <Body muted>
        Step {idx + 1} of {KYC_STEPS.length}
      </Body>
      <View
        style={{ height: 8, backgroundColor: t.lineSoft, borderRadius: 4 }}
        accessibilityRole="progressbar"
        accessibilityValue={{ min: 1, max: KYC_STEPS.length, now: idx + 1 }}
      >
        <View
          style={{
            width: `${((idx + 1) / KYC_STEPS.length) * 100}%`,
            height: 8,
            backgroundColor: t.accent,
            borderRadius: 4,
          }}
        />
      </View>
      <ErrorBox message={error} />

      {step === 'details' ? (
        <>
          <H1>Your details</H1>
          <Field
            label="First name"
            hint="As shown on your ID"
            value={d.first}
            onChangeText={(v) => setD({ ...d, first: v })}
            autoComplete="given-name"
          />
          <Field
            label="Last name"
            value={d.last}
            onChangeText={(v) => setD({ ...d, last: v })}
            autoComplete="family-name"
          />
          <H2>Date of birth</H2>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ width: 80 }}>
              <Field
                label="Day"
                keyboardType="number-pad"
                maxLength={2}
                value={d.day}
                onChangeText={(v) => setD({ ...d, day: v })}
              />
            </View>
            <View style={{ width: 80 }}>
              <Field
                label="Month"
                keyboardType="number-pad"
                maxLength={2}
                value={d.month}
                onChangeText={(v) => setD({ ...d, month: v })}
              />
            </View>
            <View style={{ width: 110 }}>
              <Field
                label="Year"
                keyboardType="number-pad"
                maxLength={4}
                value={d.year}
                onChangeText={(v) => setD({ ...d, year: v })}
              />
            </View>
          </View>
        </>
      ) : null}

      {step === 'address' ? (
        <>
          <H1>Your home address</H1>
          <Field
            label="Address line 1"
            value={d.line1}
            onChangeText={(v) => setD({ ...d, line1: v })}
            autoComplete="street-address"
          />
          <Field
            label="Address line 2 (optional)"
            value={d.line2}
            onChangeText={(v) => setD({ ...d, line2: v })}
          />
          <Field
            label="Town or city"
            value={d.town}
            onChangeText={(v) => setD({ ...d, town: v })}
          />
          <Field
            label="Postcode"
            autoCapitalize="characters"
            value={d.postcode}
            onChangeText={(v) => setD({ ...d, postcode: v })}
            autoComplete="postal-code"
          />
        </>
      ) : null}

      {step === 'document' ? (
        <>
          <H1>Photo ID</H1>
          {(Object.keys(DOCUMENT_LABELS) as DocType[]).map((k) => (
            <Pressable
              key={k}
              accessibilityRole="radio"
              accessibilityState={{ checked: d.doc === k }}
              onPress={() => setD({ ...d, doc: k })}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 }}
            >
              <View
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: 12,
                  borderWidth: 2,
                  borderColor: t.ink,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {d.doc === k ? (
                  <View
                    style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: t.ink }}
                  />
                ) : null}
              </View>
              <Body>{DOCUMENT_LABELS[k]}</Body>
            </Pressable>
          ))}
          <Body muted>Lay it flat in good light with all four corners visible.</Body>
          {photoBox(docPhoto, 'a photo of your ID', false)}
        </>
      ) : null}

      {step === 'selfie' ? (
        <>
          <H1>Take a selfie</H1>
          <Body muted>
            Face the camera with nothing covering your face. We compare it with your ID photo.
          </Body>
          {photoBox(selfie, 'a selfie', true)}
        </>
      ) : null}

      {step === 'review' ? (
        <>
          <H1>Check your answers</H1>
          <Body>
            {d.first} {d.last}
          </Body>
          <Body>
            Born{' '}
            {new Date(details.dateOfBirth).toLocaleDateString('en-GB', {
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            })}
          </Body>
          <Body>{[d.line1, d.line2, d.town, d.postcode].filter(Boolean).join(', ')}</Body>
          <Body>{DOCUMENT_LABELS[d.doc]}</Body>
          <Body muted>
            We share these details with our identity partner only to verify you, and keep them for 5
            years as UK law requires.
          </Body>
        </>
      ) : null}

      <Button title={step === 'review' ? 'Confirm and verify' : 'Continue'} onPress={next} />
      {idx > 0 ? (
        <Button title="Back" variant="ghost" onPress={() => setStep(KYC_STEPS[idx - 1]!)} />
      ) : null}
    </Screen>
  );
}
