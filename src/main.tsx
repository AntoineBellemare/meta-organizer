import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { App } from './App';
import { SessionEndedError } from './lib/session';
import { applyTheme, getTheme } from './lib/theme';
import './palette.css';
import './styles.css';

applyTheme(getTheme());

const queryClient = new QueryClient({
  defaultOptions: {
    // Small data set, so one bootstrap request refreshed on focus keeps both users in sync.
    queries: {
      staleTime: 20_000,
      refetchOnWindowFocus: true,
      // An expired sign-in fails the same way on every try, so it skips the retry.
      retry: (failures, err) => failures < 1 && !(err instanceof SessionEndedError),
    },
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
