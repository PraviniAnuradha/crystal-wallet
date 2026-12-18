import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { App } from './App';
import { createWalletApi } from './platform/backend';
import { WalletProvider } from './state/WalletProvider';
import './styles.css';

const api = await createWalletApi();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <WalletProvider api={api}>
      {/* BASE_URL is "/" locally and "/crystal-wallet/" on GitHub Pages. */}
      <BrowserRouter basename={import.meta.env.BASE_URL}>
        <App />
      </BrowserRouter>
    </WalletProvider>
  </StrictMode>,
);
