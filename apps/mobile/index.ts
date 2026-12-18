// Secure random numbers for passcode salts and idempotency keys (must load first).
import 'react-native-get-random-values';
import { registerRootComponent } from 'expo';
import { App } from './src/App';

registerRootComponent(App);
