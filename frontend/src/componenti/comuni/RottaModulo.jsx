// ============================================
// GymMaster — Disabled module route guard
// ============================================
//
// Redirects a direct visit to a turned-off optional module back to Home,
// passing the module key in router state so Home shows a brief notice.

import { Navigate } from 'react-router-dom';
import { useAuth } from '../../contesti/AuthContesto.jsx';
import { moduloAttivo } from '../../utils/moduli.js';

export default function RottaModulo({ modulo, children }) {
  const { utente } = useAuth();
  if (utente && !moduloAttivo(modulo, utente)) {
    return <Navigate to="/dashboard" replace state={{ moduloSpento: modulo }} />;
  }
  return children;
}
