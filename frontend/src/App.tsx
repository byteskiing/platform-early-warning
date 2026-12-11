import { Link, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import EarlyWarningRoutes from './StandaloneEarlyWarningModule';
import { useEffect, useState } from 'react';
import { finishPlatformSignIn, finishSilentSignIn } from './providers/platformSession';

function SilentSignIn() {
  useEffect(() => {
    void finishSilentSignIn().catch(() => undefined);
  }, []);
  return null;
}

function PlatformSignInCallback() {
  const navigate = useNavigate();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    void finishPlatformSignIn().then((destination) => {
      if (active) navigate(destination, { replace: true });
    }).catch(() => {
      if (active) setFailed(true);
    });
    return () => { active = false; };
  }, [navigate]);

  if (!failed) return null;
  return <main role="alert">未能连接平台会话。<Link to="/early-warning" replace>返回驾驶舱目录</Link></main>;
}

export default function App() {
  return (
    <Routes>
      <Route path="/early-warning/auth/callback" element={<PlatformSignInCallback />} />
      <Route path="/early-warning/auth/silent-renew" element={<SilentSignIn />} />
      <Route path="/early-warning/*" element={<EarlyWarningRoutes />} />
      <Route path="*" element={<Navigate to="/early-warning" replace />} />
    </Routes>
  );
}
