import { Navigate, Route, Routes } from 'react-router-dom';
import EarlyWarningRoutes from './EarlyWarningModule';
import { useEffect } from 'react';
import { finishSilentSignIn } from './providers/platformSession';

function SilentSignIn() {
  useEffect(() => {
    void finishSilentSignIn().catch(() => undefined);
  }, []);
  return null;
}

export default function App() {
  return (
    <Routes>
      <Route path="/early-warning/auth/silent-renew" element={<SilentSignIn />} />
      <Route path="/early-warning/*" element={<EarlyWarningRoutes />} />
      <Route path="*" element={<Navigate to="/early-warning" replace />} />
    </Routes>
  );
}
