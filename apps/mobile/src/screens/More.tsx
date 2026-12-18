import { CATEGORY_META, formatGBP, type Category } from '@crystal/core';
import { useEffect, useState } from 'react';
import { Pressable, Switch, Text, View } from 'react-native';
import { useWallet } from '../state';
import { useTheme } from '../theme';
import { Body, Button, Callout, Card, H1, H2, Screen } from '../ui';

export function InsightsScreen() {
  const { insights, snapshot } = useWallet();
  const t = useTheme();
  const month = insights.current;
  return (
    <Screen>
      <H1>Insights</H1>
      <Card>
        <Body muted>Spent this month</Body>
        <Text style={{ fontSize: 30, fontWeight: '700', color: t.ink }}>
          {formatGBP(month?.totalPence ?? 0)}
        </Text>
        <Body muted>Forecast by month end: {formatGBP(insights.forecast.projectedTotalPence)}</Body>
        <Body muted>{insights.splitCount} payments split by you</Body>
      </Card>
      <Card>
        <H2>Budgets</H2>
        {insights.budgets.map((b) => (
          <View key={b.category} style={{ gap: 4 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Body>{CATEGORY_META[b.category].label}</Body>
              <Body style={{ fontVariant: ['tabular-nums'] }}>
                {formatGBP(b.spentPence)} of {formatGBP(b.limitPence)}
              </Body>
            </View>
            <View style={{ height: 8, backgroundColor: t.lineSoft, borderRadius: 4 }}>
              <View
                style={{
                  height: 8,
                  borderRadius: 4,
                  width: `${Math.min(100, b.usage * 100)}%`,
                  backgroundColor:
                    b.state === 'over' ? t.danger : b.state === 'close' ? t.cashback : t.accent,
                }}
              />
            </View>
            <Text style={{ color: b.state === 'over' ? t.warn : t.muted, fontSize: 14 }}>
              {b.state === 'over'
                ? `${formatGBP(-b.remainingPence)} over`
                : `${formatGBP(b.remainingPence)} left`}
            </Text>
          </View>
        ))}
        {!snapshot.budgets.length ? (
          <Body muted>Set budgets on the web app to track them here.</Body>
        ) : null}
      </Card>
      <Card>
        <H2>This month by category</H2>
        {insights.breakdown.map((c) => (
          <View key={c.category} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Body>{CATEGORY_META[c.category as Category].label}</Body>
            <Body style={{ fontVariant: ['tabular-nums'] }}>{formatGBP(c.amountPence)}</Body>
          </View>
        ))}
      </Card>
    </Screen>
  );
}

export function CashbackScreen() {
  const { snapshot, api } = useWallet();
  const t = useTheme();
  const cashback = snapshot.wallet?.cashbackPence ?? 0;
  return (
    <Screen>
      <H1>Cashback</H1>
      <Card style={{ backgroundColor: t.cashbackSoft, borderColor: 'transparent' }}>
        <Text style={{ color: t.cashback, fontWeight: '700' }}>Ready to use</Text>
        <Text style={{ fontSize: 40, fontWeight: '700', color: t.ink }}>{formatGBP(cashback)}</Text>
        <Button
          title="Move to balance"
          variant="cashback"
          disabled={cashback <= 0}
          onPress={() => api.moveCashback()}
        />
      </Card>
      <H2>Offers</H2>
      {snapshot.offers.map((o) => (
        <Card key={o.id}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={{ color: t.ink, fontWeight: '700', fontSize: 16 }}>{o.merchantName}</Text>
            <Text style={{ color: t.cashback, fontWeight: '800', fontSize: 20 }}>
              {o.ratePercent}%
            </Text>
          </View>
          <Body muted>
            {o.detail} · ends {new Date(o.endsAt).toLocaleDateString('en-GB')}
          </Body>
          <Pressable
            accessibilityRole="switch"
            accessibilityState={{ checked: o.active }}
            accessibilityLabel={`${o.merchantName} offer`}
            onPress={() => api.setOfferActive(o.id, !o.active)}
            style={{
              minHeight: 46,
              borderRadius: 12,
              alignItems: 'center',
              justifyContent: 'center',
              borderWidth: 1.5,
              borderColor: o.active ? t.positive : t.cashback,
              backgroundColor: o.active ? t.surface : t.cashback,
            }}
          >
            <Text style={{ color: o.active ? t.positive : t.onAccent, fontWeight: '700' }}>
              {o.active ? '✓ Activated' : 'Activate'}
            </Text>
          </Pressable>
        </Card>
      ))}
    </Screen>
  );
}

export function SettingsScreen() {
  const { user, lock, snapshot, signOut, setLockPhase, api } = useWallet();
  const t = useTheme();
  const [bioAvailable, setBioAvailable] = useState(false);
  const [bioOn, setBioOn] = useState(false);
  useEffect(() => {
    if (!user) return;
    void lock.biometricsAvailable().then(setBioAvailable);
    void lock.isBiometricEnabled(user.uid).then(setBioOn);
  }, [lock, user]);
  if (!user) return null;
  return (
    <Screen>
      <H1>Settings</H1>
      <Card>
        <H2>Security</H2>
        <View
          style={{
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            minHeight: 48,
          }}
        >
          <View style={{ flex: 1 }}>
            <Body>Face ID or fingerprint</Body>
            <Body muted>
              {bioAvailable ? 'Unlock and approve payments' : 'Not set up on this phone'}
            </Body>
          </View>
          <Switch
            value={bioOn}
            disabled={!bioAvailable}
            accessibilityLabel="Unlock with Face ID or fingerprint"
            trackColor={{ true: t.accent }}
            onValueChange={async (v) =>
              setBioOn(await lock.setBiometricEnabled(user.uid, v, user.email))
            }
          />
        </View>
        <Button title="Lock now" variant="secondary" onPress={() => setLockPhase('locked')} />
        <Callout>
          <Body>
            Crystal locks after 5 minutes without use and 30 seconds after you leave the app.
          </Body>
        </Callout>
      </Card>
      <Card>
        <H2>Account</H2>
        <Body>{snapshot.profile?.displayName}</Body>
        <Body muted>{user.email}</Body>
        <Body muted>
          Account ending {snapshot.wallet?.accountLast4} ·{' '}
          {api.mode === 'demo' ? 'Demo mode' : 'Firebase'}
        </Body>
        <Button title="Sign out" variant="danger" onPress={signOut} />
      </Card>
    </Screen>
  );
}
