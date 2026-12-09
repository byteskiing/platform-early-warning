import { Navigate, Route, Routes } from 'react-router-dom';
import EarlyWarningRoutes from './EarlyWarningModule';

export default function App() {
  return (
    <Routes>
      <Route path="/early-warning/*" element={<EarlyWarningRoutes />} />
      <Route path="*" element={<Navigate to="/early-warning" replace />} />
    </Routes>
  );
}
