import {
  CATEGORY_META,
  autoBalance,
  balancedItems,
  formatGBP,
  formatSignedGBP,
  parseGBP,
  SPENDING_CATEGORIES,
  splitEvenly,
  type Category,
} from '@crystal/core';
import { WalletError } from '@crystal/client';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import * as Haptics from 'expo-haptics';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { HomeStackParams } from '../navigation';
import { useWallet } from '../state';
import { space, useTheme } from '../theme';
import {
  Body,
  Button,
  Callout,
  Card,
  CategoryTag,
  ErrorBox,
  Field,
  H1,
  H2,
  Screen,
  Segmented,
  TxRow,
} from '../ui';

export function TransactionsScreen({
  navigation,
}: NativeStackScreenProps<HomeStackParams, 'Transactions'>) {
  const { snapshot } = useWallet();
  const t = useTheme();
  const [q, setQ] = useState('');
  const [dir, setDir] = useState<'all' | 'in' | 'out'>('all');
  const rows = useMemo(() => {
    const query = q.trim().toLowerCase();
    return snapshot.transactions.filter(
      (tx) =>
        (dir === 'all' || (dir === 'in' ? tx.amountPence > 0 : tx.amountPence < 0)) &&
        (!query ||
          `${tx.merchantName} ${CATEGORY_META[tx.category].label}`.toLowerCase().includes(query)),
    );
  }, [snapshot.transactions, q, dir]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }} edges={['top', 'left', 'right']}>
      <FlatList
        data={rows}
        keyExtractor={(tx) => tx.id}
        contentContainerStyle={{ padding: space(4), gap: 0 }}
        ListHeaderComponent={
          <View style={{ gap: space(3), marginBottom: space(3) }}>
            <H1>Transactions</H1>
            <Field
              label="Search"
              placeholder="Merchant or category"
              value={q}
              onChangeText={setQ}
              clearButtonMode="while-editing"
            />
            <Segmented
              value={dir}
              onChange={setDir}
              options={[
                { value: 'all', label: 'All' },
                { value: 'in', label: 'Money in' },
                { value: 'out', label: 'Money out' },
              ]}
            />
            <Body muted accessibilityLiveRegion="polite">
              {rows.length} transactions
            </Body>
          </View>
        }
        ListEmptyComponent={<Body>No transactions match your search.</Body>}
        renderItem={({ item }) => (
          <TxRow
            tx={item}
            split={snapshot.allocations.has(item.id)}
            onPress={() => navigation.navigate('Transaction', { id: item.id })}
          />
        )}
      />
    </SafeAreaView>
  );
}

interface Line {
  id: string;
  label: string;
  category: Category;
  /** Typed price for items; unused for the auto-balanced "rest" line. */
  amount: string;
}

const newId = () => `line-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

export function TransactionScreen({
  route,
}: NativeStackScreenProps<HomeStackParams, 'Transaction'>) {
  const { snapshot, api } = useWallet();
  const t = useTheme();
  const tx = snapshot.transactions.find((x) => x.id === route.params.id);
  const allocation = tx ? snapshot.allocations.get(tx.id) : undefined;
  const [editing, setEditing] = useState(false);
  // lines[0] is "Rest of the payment" (worked out automatically); the others are items.
  const [rest, setRest] = useState<Line>({
    id: 'rest',
    label: '',
    category: 'groceries',
    amount: '',
  });
  const [items, setItems] = useState<Line[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [picker, setPicker] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!tx)
    return (
      <Screen>
        <Body>Transaction not found.</Body>
      </Screen>
    );
  const canSplit = tx.amountPence < 0 && tx.category !== 'transfers';
  const total = Math.abs(tx.amountPence);

  const start = () => {
    const saved = allocation?.items ?? [];
    setRest({
      id: saved[0]?.id ?? 'rest',
      label: saved[0]?.label ?? '',
      category: saved[0]?.category ?? tx.category,
      amount: '',
    });
    setItems(
      saved.length > 1
        ? saved.slice(1).map((i) => ({ ...i, amount: (i.amountPence / 100).toFixed(2) }))
        : [{ id: newId(), label: '', category: 'other', amount: '' }],
    );
    setEditing(true);
  };
  const parsed = items.map((l) => (l.amount.trim() === '' ? null : parseGBP(l.amount)));
  const { restPence, over, itemsValid } = autoBalance(tx, parsed);
  const canSave = itemsValid && !over && items.length > 0;
  const upd = (id: string, patch: Partial<Line>) =>
    id === rest.id
      ? setRest((r) => ({ ...r, ...patch }))
      : setItems((ls) => ls.map((l) => (l.id === id ? { ...l, ...patch } : l)));

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const itemList = items.map((l, i) => ({
        id: l.id,
        label: l.label.trim(),
        category: l.category,
        amountPence: parsed[i]!,
      }));
      await api.saveAllocation(
        tx.id,
        balancedItems(
          { id: rest.id, label: rest.label.trim(), category: rest.category },
          itemList,
          restPence,
        ),
        allocation?.version ?? 0,
      );
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setEditing(false);
    } catch (e) {
      setError(e instanceof WalletError ? e.message : 'Could not save your split.');
    } finally {
      setBusy(false);
    }
  };

  const categoryPicker = (l: Line) => (
    <>
      <Pressable
        onPress={() => setPicker(picker === l.id ? null : l.id)}
        accessibilityRole="button"
        accessibilityLabel={`Category: ${CATEGORY_META[l.category].label}. Change`}
        style={{
          minHeight: 48,
          borderWidth: 2,
          borderColor: t.muted,
          borderRadius: 10,
          paddingHorizontal: 12,
          justifyContent: 'center',
        }}
      >
        <Text style={{ color: t.ink, fontSize: 16 }}>{CATEGORY_META[l.category].label} ▾</Text>
      </Pressable>
      {picker === l.id ? (
        <ScrollView
          horizontal
          contentContainerStyle={{ gap: 8 }}
          showsHorizontalScrollIndicator={false}
        >
          {SPENDING_CATEGORIES.map((c) => (
            <Pressable
              key={c}
              onPress={() => {
                upd(l.id, { category: c });
                setPicker(null);
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: l.category === c }}
              style={{
                minHeight: 44,
                paddingHorizontal: 14,
                justifyContent: 'center',
                borderRadius: 22,
                borderWidth: 1.5,
                borderColor: l.category === c ? t.accent : t.line,
                backgroundColor: l.category === c ? t.accentSoft : t.surface,
              }}
            >
              <Text style={{ color: t.ink }}>{CATEGORY_META[c].label}</Text>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
    </>
  );

  return (
    <Screen>
      <Card>
        <Text style={{ color: t.ink, fontSize: 22, fontWeight: '700' }}>{tx.merchantName}</Text>
        <Text
          style={{
            color: tx.amountPence > 0 ? t.positive : t.ink,
            fontSize: 32,
            fontWeight: '700',
            fontVariant: ['tabular-nums'],
          }}
        >
          {formatSignedGBP(tx.amountPence)}
        </Text>
        <Body muted>
          {new Date(tx.createdAt).toLocaleString('en-GB', {
            dateStyle: 'medium',
            timeStyle: 'short',
          })}
        </Body>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <CategoryTag category={tx.category} />
          {tx.categorySource === 'model' && tx.categoryConfidence ? (
            <Body muted>AI, {Math.round(tx.categoryConfidence * 100)}% sure</Body>
          ) : null}
        </View>
        <Body muted>Reference {tx.reference}</Body>
        {tx.cashbackPence > 0 ? <Body>Cashback earned: {formatGBP(tx.cashbackPence)}</Body> : null}
        <Body muted>
          This record cannot be changed. Splitting only changes how it counts in your budgets.
        </Body>
      </Card>

      {tx.risk && tx.risk.level !== 'low' ? (
        <Callout tone="warn">
          <Text style={{ color: t.warn, fontWeight: '700' }}>
            We checked this payment for fraud
          </Text>
          {tx.risk.reasons.map((r) => (
            <Body key={r}>• {r}</Body>
          ))}
        </Callout>
      ) : null}

      <Card>
        <H2>How it counts in your budgets</H2>
        {!editing ? (
          <>
            {allocation ? (
              allocation.items.map((i) => (
                <View
                  key={i.id}
                  style={{
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 8,
                  }}
                >
                  <View style={{ flex: 1, gap: 4 }}>
                    <Body>{i.label || CATEGORY_META[i.category].label}</Body>
                    <CategoryTag category={i.category} />
                  </View>
                  <Body style={{ fontVariant: ['tabular-nums'] }}>{formatGBP(i.amountPence)}</Body>
                </View>
              ))
            ) : (
              <Body>
                All {formatGBP(Math.abs(tx.amountPence))} counts as{' '}
                {CATEGORY_META[tx.category].label}.
              </Body>
            )}
            {canSplit ? (
              <Button
                title={allocation ? 'Edit split' : 'Split by item'}
                variant="secondary"
                onPress={start}
              />
            ) : null}
            {allocation ? (
              <Button
                title="Undo split"
                variant="ghost"
                onPress={() => api.resetAllocation(tx.id)}
              />
            ) : null}
          </>
        ) : (
          <>
            <ErrorBox message={error} />
            <Body muted>
              Enter the price of each item you want to move to another budget. We work out the rest
              for you.
            </Body>
            {items.map((l, i) => {
              const bad = l.amount.trim() !== '' && (parsed[i] === null || parsed[i] === 0);
              return (
                <View
                  key={l.id}
                  style={{
                    borderWidth: 1,
                    borderColor: t.line,
                    borderRadius: 12,
                    padding: 12,
                    gap: 10,
                  }}
                >
                  <Field
                    label={`Item ${i + 1} (optional name)`}
                    placeholder="e.g. Knitwear"
                    value={l.label}
                    onChangeText={(v) => upd(l.id, { label: v })}
                    maxLength={60}
                  />
                  {categoryPicker(l)}
                  <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10 }}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontWeight: '600', color: t.ink, marginBottom: 6 }}>
                        Price (£)
                      </Text>
                      <TextInput
                        accessibilityLabel={`Price of item ${i + 1} in pounds`}
                        keyboardType="decimal-pad"
                        placeholder="0.00"
                        placeholderTextColor={t.muted}
                        value={l.amount}
                        onChangeText={(v) => upd(l.id, { amount: v })}
                        style={{
                          minHeight: 48,
                          borderWidth: 2,
                          borderColor: bad ? t.danger : t.muted,
                          borderRadius: 10,
                          paddingHorizontal: 12,
                          fontSize: 17,
                          color: t.ink,
                        }}
                      />
                    </View>
                    <Button
                      title="Remove"
                      variant="ghost"
                      onPress={() => setItems((ls) => ls.filter((x) => x.id !== l.id))}
                    />
                  </View>
                </View>
              );
            })}

            <View
              style={{
                backgroundColor: over ? t.warnSoft : t.accentSoft,
                borderRadius: 12,
                padding: 12,
                gap: 10,
              }}
            >
              <Field
                label="Rest of the payment (optional name)"
                placeholder="e.g. Weekly food shop"
                value={rest.label}
                onChangeText={(v) => upd(rest.id, { label: v })}
                maxLength={60}
              />
              {categoryPicker(rest)}
              <View
                accessible
                accessibilityLabel={`Rest of the payment, worked out for you: ${formatGBP(Math.max(0, restPence))}`}
                style={{
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <Body muted>Worked out for you</Body>
                <Text
                  style={{
                    fontSize: 20,
                    fontWeight: '700',
                    color: t.ink,
                    fontVariant: ['tabular-nums'],
                  }}
                >
                  {formatGBP(Math.max(0, restPence))}
                </Text>
              </View>
            </View>

            <Callout tone={over ? 'warn' : 'ok'}>
              <Text
                accessibilityLiveRegion="polite"
                style={{ fontWeight: '700', color: over ? t.warn : t.positive }}
              >
                {over
                  ? `Your items cost ${formatGBP(-restPence)} more than the ${formatGBP(total)} payment`
                  : restPence > 0
                    ? `Adds up to ${formatGBP(total)}: ${formatGBP(restPence)} stays in ${CATEGORY_META[rest.category].label}`
                    : `Adds up to ${formatGBP(total)}: your items use the whole payment`}
              </Text>
            </Callout>
            <Button
              title="Add an item"
              variant="secondary"
              disabled={items.length >= 19}
              onPress={() =>
                setItems((ls) => [...ls, { id: newId(), label: '', category: 'other', amount: '' }])
              }
            />
            {items.length > 0 ? (
              <Button
                title="Split evenly"
                variant="ghost"
                onPress={() => {
                  const parts = splitEvenly(total, items.length + 1);
                  setItems((ls) =>
                    ls.map((l, i) => ({ ...l, amount: ((parts[i + 1] ?? 0) / 100).toFixed(2) })),
                  );
                }}
              />
            ) : null}
            <Button
              title="Save split"
              onPress={save}
              disabled={!canSave}
              busy={busy}
              accessibilityHint={
                canSave
                  ? undefined
                  : over
                    ? 'Your items cost more than the payment'
                    : 'Enter a price for every item'
              }
            />
            <Button title="Cancel" variant="ghost" onPress={() => setEditing(false)} />
          </>
        )}
      </Card>
    </Screen>
  );
}
