import {
  CATEGORY_META,
  formatSignedGBP,
  LOCK_POLICY,
  type Category,
  type Transaction,
} from '@crystal/core';
import React, { useRef, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type PressableProps,
  type TextInputProps,
  type TextProps,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { space, useTheme } from './theme';

export function Screen({ children, scroll = true }: { children: ReactNode; scroll?: boolean }) {
  const t = useTheme();
  const body = <View style={{ padding: space(4), gap: space(4) }}>{children}</View>;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }} edges={['top', 'left', 'right']}>
      {scroll ? (
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: space(10) }}
        >
          {body}
        </ScrollView>
      ) : (
        body
      )}
    </SafeAreaView>
  );
}

export function H1(p: TextProps) {
  const t = useTheme();
  return (
    <Text
      accessibilityRole="header"
      {...p}
      style={[{ fontSize: 28, fontWeight: '700', color: t.ink }, p.style]}
    />
  );
}
export function H2(p: TextProps) {
  const t = useTheme();
  return (
    <Text
      accessibilityRole="header"
      {...p}
      style={[{ fontSize: 19, fontWeight: '600', color: t.ink }, p.style]}
    />
  );
}
export function Body(p: TextProps & { muted?: boolean }) {
  const t = useTheme();
  return (
    <Text
      {...p}
      style={[{ fontSize: 16, lineHeight: 23, color: p.muted ? t.muted : t.ink }, p.style]}
    />
  );
}

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const t = useTheme();
  return (
    <View
      style={[
        {
          backgroundColor: t.surface,
          borderColor: t.line,
          borderWidth: StyleSheet.hairlineWidth,
          borderRadius: 16,
          padding: space(4),
          gap: space(3),
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'cashback';
export function Button({
  title,
  variant = 'primary',
  busy,
  icon,
  ...rest
}: PressableProps & { title: string; variant?: Variant; busy?: boolean; icon?: ReactNode }) {
  const t = useTheme();
  const bg = {
    primary: t.accent,
    secondary: t.surface,
    ghost: 'transparent',
    danger: t.danger,
    cashback: t.cashback,
  }[variant];
  const fg = {
    primary: t.onAccent,
    secondary: t.ink,
    ghost: t.accent,
    danger: t.onAccent,
    cashback: t.onAccent,
  }[variant];
  const disabled = rest.disabled || busy;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled, busy: !!busy }}
      {...rest}
      disabled={disabled}
      style={({ pressed }) => [
        {
          minHeight: 50,
          borderRadius: 12,
          paddingHorizontal: space(5),
          alignItems: 'center',
          justifyContent: 'center',
          flexDirection: 'row',
          gap: 8,
          backgroundColor: bg,
          opacity: disabled ? 0.5 : pressed ? 0.85 : 1,
        },
        variant === 'secondary' && { borderWidth: 1.5, borderColor: t.muted },
      ]}
    >
      {busy ? <ActivityIndicator color={fg} /> : icon}
      <Text style={{ color: fg, fontWeight: '600', fontSize: 16 }}>{title}</Text>
    </Pressable>
  );
}

export function Field({
  label,
  hint,
  error,
  ...rest
}: TextInputProps & { label: string; hint?: string; error?: string }) {
  const t = useTheme();
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ fontWeight: '600', fontSize: 16, color: t.ink }}>{label}</Text>
      {hint ? <Text style={{ color: t.muted, fontSize: 15 }}>{hint}</Text> : null}
      {error ? (
        <Text style={{ color: t.danger, fontWeight: '600' }} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
      <TextInput
        accessibilityLabel={label}
        accessibilityHint={hint}
        placeholderTextColor={t.muted}
        {...rest}
        style={[
          {
            minHeight: 50,
            borderWidth: 2,
            borderColor: error ? t.danger : t.muted,
            borderRadius: 10,
            paddingHorizontal: 12,
            fontSize: 17,
            color: t.ink,
            backgroundColor: t.surface,
          },
          rest.style,
        ]}
      />
    </View>
  );
}

export function ErrorBox({ message }: { message?: string | null }) {
  const t = useTheme();
  if (!message) return null;
  return (
    <View
      accessibilityRole="alert"
      style={{
        borderWidth: 3,
        borderColor: t.danger,
        borderRadius: 10,
        padding: 14,
        backgroundColor: t.surface,
      }}
    >
      <Text style={{ color: t.danger, fontWeight: '600', fontSize: 16 }}>{message}</Text>
    </View>
  );
}

export function Callout({
  children,
  tone = 'info',
}: {
  children: ReactNode;
  tone?: 'info' | 'warn' | 'ok' | 'cashback';
}) {
  const t = useTheme();
  const bg = { info: t.accentSoft, warn: t.warnSoft, ok: t.positiveSoft, cashback: t.cashbackSoft }[
    tone
  ];
  return (
    <View style={{ backgroundColor: bg, borderRadius: 12, padding: 14, gap: 6 }}>{children}</View>
  );
}

/** Six-digit passcode entry: one hidden numeric input shown as dots. */
export function PasscodeField({
  label,
  value,
  onChange,
  onComplete,
  error,
  autoFocus,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  onComplete?: (v: string) => void;
  error?: string;
  autoFocus?: boolean;
}) {
  const t = useTheme();
  const ref = useRef<React.ComponentRef<typeof TextInput>>(null);
  return (
    <View style={{ gap: 8, alignItems: 'center' }}>
      <Text style={{ fontWeight: '600', fontSize: 16, color: t.ink }}>{label}</Text>
      {error ? (
        <Text
          style={{ color: t.danger, fontWeight: '600', textAlign: 'center' }}
          accessibilityLiveRegion="polite"
        >
          {error}
        </Text>
      ) : null}
      <Pressable
        onPress={() => ref.current?.focus()}
        accessibilityLabel={`${label}, ${value.length} of 6 digits entered`}
        style={{
          flexDirection: 'row',
          gap: 14,
          padding: 16,
          borderWidth: 2,
          borderColor: t.muted,
          borderRadius: 14,
        }}
      >
        {Array.from({ length: LOCK_POLICY.passcodeLength }, (_, i) => (
          <View
            key={i}
            style={{
              width: 16,
              height: 16,
              borderRadius: 8,
              borderWidth: 2,
              borderColor: i < value.length ? t.ink : t.muted,
              backgroundColor: i < value.length ? t.ink : 'transparent',
            }}
          />
        ))}
      </Pressable>
      <TextInput
        ref={ref}
        value={value}
        autoFocus={autoFocus}
        keyboardType="number-pad"
        secureTextEntry
        textContentType="oneTimeCode"
        maxLength={LOCK_POLICY.passcodeLength}
        style={{ position: 'absolute', opacity: 0, width: 1, height: 1 }}
        accessibilityLabel={label}
        onChangeText={(v) => {
          const clean = v.replace(/\D/g, '').slice(0, LOCK_POLICY.passcodeLength);
          onChange(clean);
          if (clean.length === LOCK_POLICY.passcodeLength) onComplete?.(clean);
        }}
      />
    </View>
  );
}

export function CategoryTag({ category }: { category: Category }) {
  const t = useTheme();
  const m = CATEGORY_META[category];
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: t.lineSoft,
        borderRadius: 99,
        paddingHorizontal: 10,
        paddingVertical: 3,
        alignSelf: 'flex-start',
      }}
    >
      <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: m.colour }} />
      <Text style={{ color: t.ink, fontSize: 14, fontWeight: '500' }}>{m.label}</Text>
    </View>
  );
}

const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });

export function TxRow({
  tx,
  split,
  onPress,
}: {
  tx: Transaction;
  split?: boolean;
  onPress: () => void;
}) {
  const t = useTheme();
  const sub = `${day.format(new Date(tx.createdAt))} · ${split ? 'Split across categories' : CATEGORY_META[tx.category].label}`;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${tx.merchantName}, ${formatSignedGBP(tx.amountPence)}, ${sub}`}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        minHeight: 64,
        paddingVertical: 10,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderColor: t.line,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <View
        style={{
          width: 40,
          height: 40,
          borderRadius: 20,
          backgroundColor: t.lineSoft,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text style={{ fontWeight: '700', color: t.ink }}>
          {tx.merchantName.replace(/^The /, '').charAt(0)}
        </Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text numberOfLines={1} style={{ color: t.ink, fontWeight: '500', fontSize: 16 }}>
          {tx.merchantName}
        </Text>
        <Text style={{ color: t.muted, fontSize: 14 }}>{sub}</Text>
      </View>
      <Text
        style={{
          color: tx.amountPence > 0 ? t.positive : t.ink,
          fontWeight: '600',
          fontSize: 16,
          fontVariant: ['tabular-nums'],
        }}
      >
        {formatSignedGBP(tx.amountPence)}
      </Text>
    </Pressable>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  const t = useTheme();
  return (
    <View accessibilityRole="tablist" style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(o.value)}
            style={{
              minHeight: 44,
              paddingHorizontal: 16,
              borderRadius: 22,
              justifyContent: 'center',
              borderWidth: 1.5,
              borderColor: on ? t.accent : t.muted,
              backgroundColor: on ? t.accent : t.surface,
            }}
          >
            <Text style={{ color: on ? t.onAccent : t.ink, fontWeight: '600' }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
