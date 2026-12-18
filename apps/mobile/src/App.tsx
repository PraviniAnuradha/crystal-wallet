import type { WalletApi } from '@crystal/client';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { DarkTheme, DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Text, useColorScheme, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { HomeStackParams, TabParams } from './navigation';
import { createWalletApi } from './platform';
import { SignInScreen, SignUpScreen, VerifyEmailScreen } from './screens/Auth';
import { HomeScreen } from './screens/Home';
import { KycScreen } from './screens/Kyc';
import { LockScreen, SetPasscodeScreen } from './screens/Lock';
import { CashbackScreen, InsightsScreen, SettingsScreen } from './screens/More';
import { PayScreen } from './screens/Pay';
import { TransactionScreen, TransactionsScreen } from './screens/Transactions';
import { useWallet, WalletProvider } from './state';
import { useTheme } from './theme';

const Tabs = createBottomTabNavigator<TabParams>();
const HomeStack = createNativeStackNavigator<HomeStackParams>();
const TxStack = createNativeStackNavigator<HomeStackParams>();

function HomeStackScreen() {
  return (
    <HomeStack.Navigator>
      <HomeStack.Screen name="Home" component={HomeScreen} options={{ headerShown: false }} />
      <HomeStack.Screen
        name="Transaction"
        component={TransactionScreen}
        options={{ title: 'Payment' }}
      />
    </HomeStack.Navigator>
  );
}

function TxStackScreen() {
  return (
    <TxStack.Navigator>
      <TxStack.Screen
        name="Transactions"
        component={TransactionsScreen}
        options={{ headerShown: false }}
      />
      <TxStack.Screen
        name="Transaction"
        component={TransactionScreen}
        options={{ title: 'Payment' }}
      />
    </TxStack.Navigator>
  );
}

const ICON: Record<keyof TabParams, string> = {
  HomeTab: '⌂',
  TransactionsTab: '≡',
  PayTab: '▣',
  InsightsTab: '▥',
  CashbackTab: '✦',
  SettingsTab: '⚙',
};

function MainTabs() {
  const t = useTheme();
  return (
    <Tabs.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: t.accent,
        tabBarInactiveTintColor: t.muted,
        tabBarStyle: { backgroundColor: t.surface, borderTopColor: t.line },
        tabBarIcon: ({ color }) => (
          <Text style={{ color, fontSize: 20 }} importantForAccessibility="no">
            {ICON[route.name]}
          </Text>
        ),
      })}
    >
      <Tabs.Screen name="HomeTab" component={HomeStackScreen} options={{ title: 'Home' }} />
      <Tabs.Screen
        name="TransactionsTab"
        component={TxStackScreen}
        options={{ title: 'Activity' }}
      />
      <Tabs.Screen name="PayTab" component={PayScreen} options={{ title: 'Pay' }} />
      <Tabs.Screen name="InsightsTab" component={InsightsScreen} options={{ title: 'Insights' }} />
      <Tabs.Screen name="CashbackTab" component={CashbackScreen} options={{ title: 'Cashback' }} />
      <Tabs.Screen name="SettingsTab" component={SettingsScreen} options={{ title: 'Settings' }} />
    </Tabs.Navigator>
  );
}

/** Same gate order as the web app: signed in → verified → passcode set → unlocked → KYC → app. */
function Gate() {
  const { user, authReady, snapshot, lockPhase } = useWallet();
  const [signUp, setSignUp] = useState(false);
  const t = useTheme();
  if (!authReady || (user && (lockPhase === 'checking' || snapshot.status === 'loading'))) {
    return (
      <View
        style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: t.bg }}
      >
        <ActivityIndicator size="large" color={t.accent} accessibilityLabel="Loading" />
      </View>
    );
  }
  if (!user)
    return signUp ? (
      <SignUpScreen onBack={() => setSignUp(false)} />
    ) : (
      <SignInScreen onCreate={() => setSignUp(true)} />
    );
  if (!user.emailVerified) return <VerifyEmailScreen />;
  if (lockPhase === 'needs_setup') return <SetPasscodeScreen />;
  if (lockPhase === 'locked') return <LockScreen />;
  if (snapshot.profile?.kycStatus !== 'approved') return <KycScreen />;
  return <MainTabs />;
}

export function App() {
  const [api, setApi] = useState<WalletApi | null>(null);
  const scheme = useColorScheme();
  useEffect(() => {
    void createWalletApi().then(setApi);
  }, []);
  return (
    <SafeAreaProvider>
      <StatusBar style="auto" />
      <NavigationContainer theme={scheme === 'dark' ? DarkTheme : DefaultTheme}>
        {api ? (
          <WalletProvider api={api}>
            <Gate />
          </WalletProvider>
        ) : null}
      </NavigationContainer>
    </SafeAreaProvider>
  );
}
