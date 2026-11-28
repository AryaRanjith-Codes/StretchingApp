import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

/**
 * Role-based route guard. Wraps one or more child routes and only renders
 * them when the signed-in user's profile role matches `allow`.
 *
 *  - Not signed in                 → bounce to /auth (same as ProtectedRoute).
 *  - Session is still hydrating    → show the lightweight loading shell.
 *  - Signed in but no profile row  → bounce to /dashboard. The dashboard's
 *                                    own router will render the
 *                                    "Profile not found" state.
 *  - Signed in, wrong role         → bounce to /dashboard. That page will
 *                                    render the correct view for their
 *                                    actual role, instead of a hard 403.
 *                                    Prevents a role mismatch from stranding
 *                                    the user on a dead page.
 *
 * Usage:
 *   <Route path="/coach/settings" element={
 *     <ProtectedRoute>
 *       <RequireRole allow="coach">
 *         <CoachSettingsPage />
 *       </RequireRole>
 *     </ProtectedRoute>
 *   } />
 *
 * `allow` can be a single role string or an array for routes that accept
 * multiple roles (e.g. allow={['coach', 'admin']}).
 *
 * Note: this is UX only. The real authorization boundary is Supabase RLS.
 * Any data a role shouldn't read must also be blocked at the DB level.
 */
export default function RequireRole({ allow, children }) {
  const { session, profile, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-950 text-slate-400 text-sm">
        Loading…
      </div>
    );
  }

  if (!session) {
    return <Navigate to="/auth" replace state={{ from: location }} />;
  }

  if (!profile) {
    // Let the dashboard surface the "profile not found" message once; don't
    // duplicate that UI here.
    return <Navigate to="/dashboard" replace />;
  }

  const allowed = Array.isArray(allow) ? allow : [allow];
  if (!allowed.includes(profile.role)) {
    return <Navigate to="/dashboard" replace />;
  }

  return children;
}
