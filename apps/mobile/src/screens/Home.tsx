import { CATEGORY_META, formatGBP, type Category } from '@crystal/core';
import { uuid, WalletError } from '@crystal/client';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import type { HomeStackParams } from '../navigation';
import { useWallet } from '../state';
import { space, useTheme } from '../theme';
import { Body, Button, Card, H1, H2, Screen, TxRow } from '../ui';

const monthShort = (key: string) =>
  new Intl.DateTimeFormat('en-GB', { month: 'short' }).format(new Date(`${key}-01T00:00:00Z`));

export function HomeScreen({ navigation }: NativeStackScreenProps<HomeStackParams, 'Home'>) {
  const { snapshot, insights, api, user } = useWallet();
  const t = useTheme();
  const [hidden, setHidden] = useState(false);
  const [selected, setSelected] = useState(insights.current?.month);
  const wallet = snapshot.wallet;
  const month = insights.months.find((m) => m.month === selected) ?? insights.current;
  const max = Math.max(1, ...insights.months.map((m) => m.totalPence));

  const topUp = () =>
    Alert.alert('Add money', 'Top up from your debit card ending 7730', [
      ...[1000, 2000, 5000].map((p) => ({
        text: formatGBP(p),
        onPress: async () => {
          try {
            await api.topUp(p, uuid());
          } catch (e) {
            Alert.alert('Top-up failed', e instanceof WalletError ? e.message : 'Try again.');
          }
        },
      })),
      { text: 'Cancel', style: 'cancel' as const },
    ]);

  return (
    <Screen>
      <H1>Hello{user?.displayName ? `, ${user.displayName.split(' ')[0]}` : ''}</H1>

      <View style={{ backgroundColor: t.hero, borderRadius: 18, padding: space(5), gap: space(3) }}>
        <View
          style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}
        >
          <Text style={{ color: '#C5CFDF', fontWeight: '500' }}>Available balance</Text>
          <Pressable
            onPress={() => setHidden(!hidden)}
            accessibilityRole="button"
            accessibilityLabel={hidden ? 'Show balance' : 'Hide balance'}
            style={{
              minHeight: 44,
              paddingHorizontal: 14,
              borderRadius: 22,
              borderWidth: 1,
              borderColor: '#8493AB',
              justifyContent: 'center',
            }}
          >
            <Text style={{ color: '#fff', fontWeight: '500' }}>{hidden ? 'Show' : 'Hide'}</Text>
          </Pressable>
        </View>
        <Text
          style={{ color: '#fff', fontSize: 40, fontWeight: '700', fontVariant: ['tabular-nums'] }}
          accessibilityLabel={
            hidden ? 'Balance hidden' : `Available balance ${formatGBP(wallet?.balancePence ?? 0)}`
          }
        >
          {hidden ? '£ • • • •' : formatGBP(wallet?.balancePence ?? 0)}
        </Text>
        <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
          {[
            { label: 'Add money', onPress: topUp },
            { label: 'Scan to pay', onPress: () => navigation.getParent()?.navigate('PayTab') },
          ].map((b) => (
            <Pressable
              key={b.label}
              onPress={b.onPress}
              accessibilityRole="button"
              style={{
                minHeight: 46,
                paddingHorizontal: 18,
                borderRadius: 12,
                justifyContent: 'center',
                backgroundColor: '#fff',
              }}
            >
              <Text style={{ color: '#0E1A2B', fontWeight: '600' }}>{b.label}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      <Card>
        <Text style={{ color: t.muted, fontWeight: '600' }}>Forecast for this month</Text>
        <Text style={{ color: t.ink, fontSize: 28, fontWeight: '700' }}>
          {formatGBP(insights.forecast.projectedTotalPence)}
        </Text>
        <Body muted>
          Likely {formatGBP(insights.forecast.lowPence)} to {formatGBP(insights.forecast.highPence)}
          , {insights.forecast.daysRemaining} days to go.
        </Body>
        {insights.forecast.safeDailyPence !== null ? (
          <Body
            style={{ color: insights.forecast.overBudget ? t.warn : t.positive, fontWeight: '600' }}
          >
            {insights.forecast.overBudget
              ? insights.forecast.safeDailyPence > 0
                ? `Heading over budget. Aim for ${formatGBP(insights.forecast.safeDailyPence)} a day.`
                : 'You have used this month’s budget.'
              : `On track: about ${formatGBP(insights.forecast.safeDailyPence)} a day to spend.`}
          </Body>
        ) : null}
      </Card>

      <Card>
        <H2>Monthly spending</H2>
        <View
          style={{ flexDirection: 'row', alignItems: 'flex-end', height: 170, gap: 8 }}
          accessibilityRole="adjustable"
        >
          {insights.months.map((m) => {
            const on = m.month === month?.month;
            return (
              <Pressable
                key={m.month}
                onPress={() => setSelected(m.month)}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`${monthShort(m.month)}: ${formatGBP(m.totalPence)}`}
                style={{
                  flex: 1,
                  alignItems: 'center',
                  justifyContent: 'flex-end',
                  height: '100%',
                  gap: 4,
                }}
              >
                <Text style={{ fontSize: 11, color: t.ink, fontWeight: on ? '700' : '400' }}>
                  £{Math.round(m.totalPence / 100)}
                </Text>
                <View
                  style={{
                    width: '70%',
                    height: `${Math.max(4, (m.totalPence / max) * 75)}%`,
                    backgroundColor: on ? t.accent : '#8C9CBF',
                    borderTopLeftRadius: 6,
                    borderTopRightRadius: 6,
                  }}
                />
                <Text style={{ fontSize: 13, color: t.ink, fontWeight: on ? '700' : '400' }}>
                  {monthShort(m.month)}
                </Text>
              </Pressable>
            );
          })}
        </View>
        {month
          ? Object.entries(month.byCategory)
              .sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))
              .slice(0, 5)
              .map(([c, p]) => (
                <View key={c} style={{ gap: 4 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Body>{CATEGORY_META[c as Category].label}</Body>
                    <Body style={{ fontVariant: ['tabular-nums'] }}>{formatGBP(p ?? 0)}</Body>
                  </View>
                  <View style={{ height: 8, backgroundColor: t.lineSoft, borderRadius: 4 }}>
                    <View
                      style={{
                        height: 8,
                        borderRadius: 4,
                        width: `${((p ?? 0) / month.totalPence) * 100}%`,
                        backgroundColor: CATEGORY_META[c as Category].colour,
                      }}
                    />
                  </View>
                </View>
              ))
          : null}
      </Card>

      <Card>
        <View
          style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}
        >
          <H2>Recent</H2>
          <Button
            title="View all"
            variant="ghost"
            onPress={() => navigation.getParent()?.navigate('TransactionsTab')}
          />
        </View>
        {snapshot.transactions.slice(0, 5).map((tx) => (
          <TxRow
            key={tx.id}
            tx={tx}
            split={snapshot.allocations.has(tx.id)}
            onPress={() => navigation.navigate('Transaction', { id: tx.id })}
          />
        ))}
      </Card>
    </Screen>
  );
}
