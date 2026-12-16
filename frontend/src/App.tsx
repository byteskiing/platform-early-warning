import { useCallback } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import OidcAuthCallbackPage from '@designer-common/auth/OidcAuthCallbackPage';
import OidcSilentRenewPage from '@designer-common/auth/OidcSilentRenewPage';
import StandaloneAuthGate from '@designer-common/auth/StandaloneAuthGate';
import StandaloneSignedOutPage from '@designer-common/auth/StandaloneSignedOutPage';
import { useAuthStore } from '@shell-shared/stores/auth.store';
import EarlyWarningRoutes from './StandaloneEarlyWarningModule';

const DEFAULT_PATH = '/early-warning';

export default function App() {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const isInitialized = useAuthStore((state) => state.isInitialized);
  const isSigningOut = useAuthStore((state) => state.isSigningOut);
  const initialize = useAuthStore((state) => state.initialize);
  const startLogin = useAuthStore((state) => state.startLogin);
  const completeLogin = useAuthStore((state) => state.completeLogin);
  const completeSilentRenew = useAuthStore((state) => state.completeSilentRenew);

  const startStandaloneLogin = useCallback(async (returnTo?: string) => {
    await startLogin(returnTo);
    return true;
  }, [startLogin]);

  return (
    <Routes>
      <Route
        path="/early-warning/auth/callback"
        element={<OidcAuthCallbackPage completeLogin={completeLogin} loginPath={DEFAULT_PATH} />}
      />
      <Route
        path="/early-warning/auth/silent-renew"
        element={<OidcSilentRenewPage completeSilentRenew={completeSilentRenew} />}
      />
      <Route
        path="/early-warning/signed-out"
        element={<StandaloneSignedOutPage onStartLogin={startStandaloneLogin} returnTo={DEFAULT_PATH} />}
      />
      <Route
        path="/early-warning/*"
        element={
          <StandaloneAuthGate
            appName="工艺过程智能预警"
            isInitialized={isInitialized}
            isAuthenticated={isAuthenticated}
            isSigningOut={isSigningOut}
            initializeAuth={initialize}
            onStartLogin={startStandaloneLogin}
          >
            <EarlyWarningRoutes />
          </StandaloneAuthGate>
        }
      />
      <Route path="*" element={<Navigate to={DEFAULT_PATH} replace />} />
    </Routes>
  );
}
