import React from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import Dashboard from './pages/Dashboard.jsx';
import Overlay from './pages/Overlay.jsx';
import FirstRedeemerOverlay from './pages/FirstRedeemerOverlay.jsx';

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Dashboard />} />
      <Route path="/overlay/:token" element={<Overlay />} />
      <Route path="/overlay" element={<Overlay />} />
      <Route path="/first-redeemer/:token" element={<FirstRedeemerOverlay />} />
      <Route path="/overlay.html" element={<FirstRedeemerOverlay />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
