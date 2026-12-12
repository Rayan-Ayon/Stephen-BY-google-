import React, { useState, useEffect } from 'react';
import { Toaster, toast } from 'sonner';
import { supabase, completeOAuthCallback, POST_AUTH_REDIRECT_KEY } from './supabaseClient';
import { AuthProvider, useAuth } from './authContext';
import Dashboard from './components/Dashboard';
import LandingPage from './components/LandingPage';
import SuperAdminView from './components/SuperAdminView';
import OrgSpaceView from './components/OrgSpaceView';
import { JoinOrgView, PENDING_ORG_INVITE_TOKEN_KEY } from './components/JoinOrgView';
import RequestWorkspaceView from './components/RequestWorkspaceView';
import ActivationView from './components/ActivationView';
import { InstitutionLoginView } from './components/auth/InstitutionLoginView';
import StudentAuthCanvas from './components/auth/StudentAuthCanvas';
import { PublicPricingView } from './components/PublicPricingView';
import { FeaturesShowcaseView } from './components/navigation/FeaturesShowcaseView';
import { LearnHubView } from './components/navigation/LearnHubView';
import { BusinessPortalView } from './components/navigation/BusinessPortalView';
import { WorkspaceProvider } from './workspaceContext';
import { RayanChatProvider } from './context/RayanChatContext';
import { initMockDb } from './utils/mockDb';

export type Theme = 'light' | 'dark';
export type AuthType = 'login' | 'signup' | null;

class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { hasError: boolean }> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: any, errorInfo: any) {
    console.error("Dashboard error:", error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex flex-col items-center justify-center h-screen bg-canvas text-white p-8">
          <h1 className="text-2xl font-bold mb-4">Something went wrong.</h1>
          <p className="text-gray-400 mb-6 text-center">We encountered an error while loading the dashboard. Please check your console for details.</p>
          <button
            onClick={() => window.location.reload()}
            className="px-6 py-2 bg-white text-black font-bold rounded-full"
          >
            Reload App
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

const AppContent: React.FC = () => {
  const { userId, userEmail, isLoading: authLoading, isAuthenticated, signOut, refreshSession } = useAuth();
  const [theme, setTheme] = useState<Theme>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('stephen_theme');
      if (saved === 'light' || saved === 'dark') return saved;
    }
    return 'dark';
  });
  const [showDashboard, setShowDashboard] = useState(false);
  const [initialView, setInitialView] = useState('add_content');
  const [sessionChecked, setSessionChecked] = useState(false);
  const [isHandlingAuthCallback, setIsHandlingAuthCallback] = useState(() => {
    if (typeof window === 'undefined') return false;
    const p = window.location.pathname;
    const s = window.location.search;
    const h = window.location.hash;
    return p.startsWith('/auth/callback') || s.includes('code=') || s.includes('error=') || h.includes('access_token=');
  });
  const [spaceCode, setSpaceCode] = useState('');
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [isOrgManager, setIsOrgManager] = useState(false);
  const [currentPath, setCurrentPath] = useState(window.location.pathname);

  useEffect(() => {
    const handlePopState = () => {
      setCurrentPath(window.location.pathname);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    let active = true;
    const processCallback = async () => {
      const result = await completeOAuthCallback();
      if (!active) return;

      if (result.handled) {
        if (result.authenticated) {
          await refreshSession();
          if (!active) return;
          const pendingInviteToken = sessionStorage.getItem(PENDING_ORG_INVITE_TOKEN_KEY)?.trim();
          const storedNext = sessionStorage.getItem(POST_AUTH_REDIRECT_KEY)?.trim();
          const resolvedNext = result.nextPath || storedNext;
          sessionStorage.removeItem(POST_AUTH_REDIRECT_KEY);

          const curPath = window.location.pathname;
          const isOrgPath = resolvedNext?.startsWith('/org-space') || curPath.startsWith('/org-space');
          const isSuperAdminPath =
            resolvedNext === '/superadmin' ||
            resolvedNext === '/super-admin' ||
            curPath === '/superadmin' ||
            curPath === '/super-admin' ||
            curPath.startsWith('/superadmin');

          if (pendingInviteToken && !isOrgPath && !isSuperAdminPath) {
            const joinUrl = `/join-org?token=${encodeURIComponent(pendingInviteToken)}`;
            window.history.replaceState({}, '', joinUrl);
            setCurrentPath('/join-org');
          } else {
            const targetPath = isSuperAdminPath
              ? '/superadmin'
              : isOrgPath
                ? '/org-space'
                : resolvedNext || '/';
            window.history.replaceState({}, '', targetPath);
            setCurrentPath(targetPath);
            if (isSuperAdminPath) {
              setIsSuperAdmin(true);
            } else if (isOrgPath) {
              setIsOrgManager(true);
            } else {
              setShowDashboard(true);
            }
          }
          toast.success('Signed in with Google');
        } else if (result.error) {
          console.error('[AUTH_CALLBACK] OAuth error:', result.error);
          toast.error(`Google Sign-In failed: ${result.error}`);
          window.history.replaceState({}, '', '/login');
          setCurrentPath('/login');
        } else {
          window.history.replaceState({}, '', '/');
          setCurrentPath('/');
        }
      }
      if (active) {
        setIsHandlingAuthCallback(false);
      }
    };

    processCallback();
    return () => {
      active = false;
    };
  }, [refreshSession]);

  useEffect(() => {
    initMockDb();
    const path = window.location.pathname;
    if (path === '/super-admin' || path === '/superadmin' || path.startsWith('/superadmin')) {
      setIsSuperAdmin(true);
    }
    if (path === '/ielts/reading' || path.startsWith('/ielts') || path.startsWith('/reading')) {
      setShowDashboard(true);
      setInitialView('reading_hub');
    }
    if (path === '/support') {
      setShowDashboard(true);
      setInitialView('support');
    }
    if (path === '/portal/community' || path === '/community' || path.startsWith('/portal/community')) {
      setShowDashboard(true);
      setInitialView('community');
    }
    if (path === '/coaching/evaluations' || path.startsWith('/coaching')) {
      setIsOrgManager(true);
    } else if (path === '/org-space' || path.startsWith('/org')) {
      setIsOrgManager(true);
    }
    localStorage.removeItem('stephen_active_tenant_session');
  }, []);

  useEffect(() => {
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
      document.documentElement.classList.remove('light');
      document.body.classList.add('dark');
      document.body.classList.remove('light');
      document.body.style.backgroundColor = '#0A0B0D';
    } else {
      document.documentElement.classList.remove('dark');
      document.documentElement.classList.add('light');
      document.body.classList.remove('dark');
      document.body.classList.add('light');
      document.body.style.backgroundColor = '#f8fafc';
    }
  }, [theme]);

  useEffect(() => {
    if (!authLoading) {
      if (isAuthenticated) {
        const storedNext = sessionStorage.getItem(POST_AUTH_REDIRECT_KEY)?.trim();
        if (storedNext?.startsWith('/org-space')) {
          sessionStorage.removeItem(POST_AUTH_REDIRECT_KEY);
          window.history.replaceState({}, '', '/org-space');
          setCurrentPath('/org-space');
          setIsOrgManager(true);
        } else if (storedNext === '/superadmin' || storedNext === '/super-admin') {
          sessionStorage.removeItem(POST_AUTH_REDIRECT_KEY);
          window.history.replaceState({}, '', '/superadmin');
          setCurrentPath('/superadmin');
          setIsSuperAdmin(true);
        } else {
          setShowDashboard(true);
        }
      }
      setSessionChecked(true);
    }
  }, [authLoading, isAuthenticated]);

  const toggleTheme = () => {
    setTheme(prevTheme => {
      const next = prevTheme === 'dark' ? 'light' : 'dark';
      if (typeof window !== 'undefined') {
        localStorage.setItem('stephen_theme', next);
      }
      return next;
    });
  };

  const handleStartLearning = (view: string = 'add_content') => {
    if (currentPath !== '/') {
      window.history.pushState({}, '', '/');
      setCurrentPath('/');
    }
    setInitialView(view);
    setShowDashboard(true);
  };

  const handleAuthNavigation = (type: AuthType) => {
    const target = type === 'signup' ? '/signup' : '/login';
    window.history.pushState({}, '', target);
    setCurrentPath(target);
  };

  const handleAuthSuccess = (email: string, code: string = '') => {
    setSpaceCode(code);
    handleStartLearning();
  };

  const handleLogout = async () => {
    localStorage.removeItem('stephen_active_tenant_session');
    await signOut();
    setSpaceCode('');
    setShowDashboard(false);
  };

  if (isHandlingAuthCallback || currentPath.startsWith('/auth/callback')) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-canvas text-white p-8">
        <div className="w-8 h-8 border-2 border-white/20 border-t-white rounded-full animate-spin mb-4" />
        <p className="text-sm text-gray-300">Completing Google Sign-In...</p>
      </div>
    );
  }

  const isActivation = currentPath === '/activate';

  if (isActivation) {
    return (
      <ActivationView
        onComplete={() => {
          window.history.pushState({}, '', '/');
          setCurrentPath('/');
          window.location.reload();
        }}
      />
    );
  }

  const isRequestWorkspace =
    currentPath === '/request-workspace' || currentPath.startsWith('/request-workspace');
  if (isRequestWorkspace) {
    return (
      <>
        <RequestWorkspaceView
          onBack={() => {
            window.history.pushState({}, '', '/');
            setCurrentPath('/');
          }}
          onGoInstitutionLogin={() => {
            window.history.pushState({}, '', '/institution/login');
            setCurrentPath('/institution/login');
          }}
        />
        <Toaster position="bottom-right" />
      </>
    );
  }

  // ── Dedicated Institutional B2B Login Route ──
  const isInstitutionLogin = currentPath.startsWith('/institution/login');

  if (isInstitutionLogin) {
    return (
      <InstitutionLoginView
        onSuccess={() => {
          sessionStorage.removeItem(POST_AUTH_REDIRECT_KEY);
          window.history.pushState({}, '', '/org-space');
          setCurrentPath('/org-space');
          setIsOrgManager(true);
        }}
        onSwitchToStudent={() => {
          window.history.pushState({}, '', '/login');
          setCurrentPath('/login');
        }}
        onExit={() => {
          window.history.pushState({}, '', '/');
          setCurrentPath('/');
        }}
      />
    );
  }

  const isJoinOrg = currentPath === '/join-org' || currentPath.startsWith('/join-org');
  if (isJoinOrg) {
    return (
      <>
        <JoinOrgView
          onRequireLogin={() => {
            window.history.pushState({}, '', '/login');
            setCurrentPath('/login');
          }}
          onJoined={() => {
            window.history.pushState({}, '', '/');
            setCurrentPath('/');
            setShowDashboard(true);
          }}
        />
        <Toaster position="bottom-right" />
      </>
    );
  }

  // ── Dedicated Student Candidate Split-Screen Auth Route (/login & /signup) ──
  const isStudentAuth =
    currentPath === '/login' ||
    currentPath.startsWith('/login') ||
    currentPath === '/signup' ||
    currentPath.startsWith('/signup');

  if (isStudentAuth) {
    return (
      <StudentAuthCanvas
        initialMode={currentPath.startsWith('/signup') ? 'signup' : 'login'}
        onSuccess={(email) => {
          const pendingInviteToken = sessionStorage.getItem(PENDING_ORG_INVITE_TOKEN_KEY)?.trim();
          if (pendingInviteToken) {
            const joinUrl = `/join-org?token=${encodeURIComponent(pendingInviteToken)}`;
            window.history.pushState({}, '', joinUrl);
            setCurrentPath('/join-org');
            return;
          }
          handleAuthSuccess(email, '');
          window.history.pushState({}, '', '/');
          setCurrentPath('/');
        }}
        onExit={() => {
          window.history.pushState({}, '', '/');
          setCurrentPath('/');
        }}
        onSwitchToInstitution={() => {
          window.history.pushState({}, '', '/institution/login');
          setCurrentPath('/institution/login');
        }}
      />
    );
  }

  const isPricing = currentPath === '/pricing' || currentPath.startsWith('/pricing');
  if (isPricing) {
    return (
      <div className={`transition-colors duration-300 ${theme === 'dark' ? 'dark text-neutral-200' : 'text-neutral-800'}`} style={{ fontFamily: "'Inter', sans-serif" }}>
        <PublicPricingView
          theme={theme}
          toggleTheme={toggleTheme}
          userEmail={userEmail}
          onAuth={handleAuthNavigation}
          onStartLearning={handleStartLearning}
          onNavigate={(path) => {
            window.history.pushState({}, '', path);
            setCurrentPath(path);
          }}
        />
      </div>
    );
  }

  const isFeatures = currentPath === '/features' || currentPath.startsWith('/features');
  if (isFeatures) {
    return (
      <div className={`transition-colors duration-300 ${theme === 'dark' ? 'dark text-neutral-200' : 'text-neutral-800'}`} style={{ fontFamily: "'Inter', sans-serif" }}>
        <FeaturesShowcaseView
          theme={theme}
          toggleTheme={toggleTheme}
          userEmail={userEmail}
          onAuth={handleAuthNavigation}
          onStartLearning={handleStartLearning}
          onNavigate={(path) => {
            window.history.pushState({}, '', path);
            setCurrentPath(path);
          }}
          subPath={currentPath}
        />
      </div>
    );
  }

  const isLearn = currentPath === '/learn' || currentPath.startsWith('/learn');
  if (isLearn) {
    return (
      <div className={`transition-colors duration-300 ${theme === 'dark' ? 'dark text-neutral-200' : 'text-neutral-800'}`} style={{ fontFamily: "'Inter', sans-serif" }}>
        <LearnHubView
          theme={theme}
          toggleTheme={toggleTheme}
          userEmail={userEmail}
          onAuth={handleAuthNavigation}
          onStartLearning={handleStartLearning}
          onNavigate={(path) => {
            window.history.pushState({}, '', path);
            setCurrentPath(path);
          }}
          subPath={currentPath}
        />
      </div>
    );
  }

  const isBusiness = currentPath === '/business' || currentPath.startsWith('/business');
  if (isBusiness) {
    return (
      <div className={`transition-colors duration-300 ${theme === 'dark' ? 'dark text-neutral-200' : 'text-neutral-800'}`} style={{ fontFamily: "'Inter', sans-serif" }}>
        <BusinessPortalView
          theme={theme}
          toggleTheme={toggleTheme}
          userEmail={userEmail}
          onAuth={handleAuthNavigation}
          onStartLearning={handleStartLearning}
          onNavigate={(path) => {
            window.history.pushState({}, '', path);
            setCurrentPath(path);
          }}
          subPath={currentPath}
        />
      </div>
    );
  }

  const handleOrgAccess = () => {
    window.history.pushState({}, '', '/org-space');
    setIsOrgManager(true);
  };

  if (isOrgManager) {
    if (authLoading) {
      return (
        <div className="w-screen h-screen bg-[#0D0F12] text-white flex flex-col items-center justify-center gap-3">
          <div className="w-8 h-8 border-2 border-rose-500/30 border-t-rose-500 rounded-full animate-spin" />
          <p className="text-xs text-slate-400">Verifying coaching faculty session...</p>
        </div>
      );
    }

    if (!isAuthenticated) {
      return (
        <>
          <InstitutionLoginView
            onSuccess={() => {
              window.history.pushState({}, '', '/org-space');
              setCurrentPath('/org-space');
              setIsOrgManager(true);
            }}
            onSwitchToStudent={() => {
              setIsOrgManager(false);
              window.history.pushState({}, '', '/login');
              setCurrentPath('/login');
            }}
            onExit={() => {
              setIsOrgManager(false);
              window.history.pushState({}, '', '/');
              setCurrentPath('/');
            }}
          />
          <Toaster position="bottom-right" />
        </>
      );
    }

    const isCoachingEval =
      window.location.pathname === '/coaching/evaluations' ||
      window.location.pathname.startsWith('/coaching');
    return (
      <div className="w-screen h-screen overflow-hidden bg-canvas text-neutral-200 font-sans">
        <OrgSpaceView
          onExit={() => {
            setIsOrgManager(false);
            window.history.pushState({}, '', '/');
            window.location.reload();
          }}
          initialSubView={isCoachingEval ? 'evaluation_studio' : 'overview_main'}
        />
        <Toaster position="bottom-right" />
      </div>
    );
  }

  if (isSuperAdmin || currentPath === '/superadmin' || currentPath === '/super-admin' || currentPath.startsWith('/superadmin')) {
    return (
      <div className="w-screen h-screen overflow-hidden bg-canvas text-neutral-200 font-sans">
        <SuperAdminView />
        <Toaster position="bottom-right" />
      </div>
    );
  }

  return (
    <div className={`min-h-screen bg-canvas text-neutral-200 font-sans ${theme === 'dark' ? 'dark' : ''}`}>
      {showDashboard ? (
        <ErrorBoundary>
          <WorkspaceProvider>
            <RayanChatProvider initialEmail={userEmail || ''}>
              <Dashboard
                toggleTheme={toggleTheme}
                theme={theme}
                initialView={initialView}
                onExit={() => setShowDashboard(false)}
                userEmail={userEmail}
                userId={userId}
                spaceCode={spaceCode}
                onLogout={handleLogout}
              />
            </RayanChatProvider>
          </WorkspaceProvider>
        </ErrorBoundary>
      ) : (
        <LandingPage
          onStartLearning={handleStartLearning}
          onAuth={handleAuthNavigation}
          toggleTheme={toggleTheme}
          theme={theme}
          userEmail={userEmail}
          onOrgAccess={handleOrgAccess}
          onNavigateInstitutionLogin={() => {
            window.history.pushState({}, '', '/institution/login');
            setCurrentPath('/institution/login');
          }}
          onNavigate={(path) => {
            window.history.pushState({}, '', path);
            setCurrentPath(path);
          }}
        />
      )}

      <Toaster
        position="bottom-right"
        toastOptions={{
          style: {
            background: '#14161A',
            color: '#fff',
            border: '1px solid #22262F'
          }
        }}
      />
    </div>
  );
};

const App: React.FC = () => {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
};

export default App;
