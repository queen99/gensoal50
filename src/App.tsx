import { useEffect, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from './lib/firebase';
import {
  FALLBACK_INSTITUTION,
  getActiveInstitution,
  restoreSessionIfActive,
  signOutAccount,
} from './lib/firestoreService';
import type { AppRoute, AuthSession, InstitutionProfile } from './types';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LandingPage } from './components/LandingPage';
import { LoginView } from './components/LoginView';
import { OfflineIndicator } from './components/PWAInstallButton';
import { WorkspaceShell } from './components/WorkspaceShell';

const SESSION_HINT_KEY = 'ks_has_active_session';

function readSessionHint(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(SESSION_HINT_KEY) === '1';
  } catch {
    return false;
  }
}

function writeSessionHint(active: boolean) {
  if (typeof window === 'undefined') return;
  try {
    if (active) {
      window.localStorage.setItem(SESSION_HINT_KEY, '1');
    } else {
      window.localStorage.removeItem(SESSION_HINT_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export default function App() {
  const [route, setRoute] = useState<AppRoute>(() =>
    readSessionHint() ? 'workspace' : 'landing'
  );
  const [institution, setInstitution] = useState<InstitutionProfile>(FALLBACK_INSTITUTION);
  const [session, setSession] = useState<AuthSession | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const userChoseLandingRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    void getActiveInstitution().then((inst) => {
      if (!cancelled) setInstitution(inst);
    });

    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      if (!firebaseUser) {
        if (!cancelled) {
          writeSessionHint(false);
          setSession(null);
          setRoute((prev) => (prev === 'workspace' ? 'landing' : prev));
          setAuthReady(true);
        }
        return;
      }

      try {
        const restored = await restoreSessionIfActive();
        if (!cancelled && restored) {
          writeSessionHint(true);
          setSession(restored.session);
          setInstitution(restored.institution);
          if (!userChoseLandingRef.current) {
            setRoute('workspace');
          }
        }
      } catch {
        // Suspended or unregistered session is signed out cleanly by restoreSessionIfActive
        if (!cancelled) {
          writeSessionHint(false);
          setSession(null);
          setRoute('landing');
        }
      } finally {
        if (!cancelled) setAuthReady(true);
      }
    });

    return () => {
      cancelled = true;
      unsub();
    };
  }, []);

  function handleNavigateLogin() {
    userChoseLandingRef.current = false;
    setRoute('login');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleBackToLanding() {
    userChoseLandingRef.current = true;
    setRoute('landing');
  }

  function handleAuthenticated(payload: {
    session: AuthSession;
    institution: InstitutionProfile;
  }) {
    userChoseLandingRef.current = false;
    writeSessionHint(true);
    setSession(payload.session);
    setInstitution(payload.institution);
    setRoute('workspace');
  }

  async function handleLogout() {
    userChoseLandingRef.current = false;
    writeSessionHint(false);
    await signOutAccount();
    setSession(null);
    setRoute('landing');
  }

  return (
    <ErrorBoundary>
      {!authReady && route === 'workspace' ? (
        <div className="min-h-screen bg-[#FAF8FF] flex items-center justify-center p-6">
          <div className="text-sm text-[#434655] font-medium">Memeriksa sesi pengguna...</div>
        </div>
      ) : route === 'login' ? (
        <LoginView
          institution={institution}
          onBackToLanding={handleBackToLanding}
          onAuthenticated={handleAuthenticated}
        />
      ) : route === 'workspace' && session ? (
        <WorkspaceShell
          session={session}
          institution={institution}
          onInstitutionUpdated={(next) => setInstitution(next)}
          onBackToLanding={handleBackToLanding}
          onLogout={handleLogout}
        />
      ) : (
        <LandingPage
          institution={institution}
          isAuthenticated={Boolean(session)}
          onNavigateLogin={handleNavigateLogin}
          onEnterWorkspace={() => {
            userChoseLandingRef.current = false;
            if (session) setRoute('workspace');
            else handleNavigateLogin();
          }}
        />
      )}
      <OfflineIndicator />
    </ErrorBoundary>
  );
}
