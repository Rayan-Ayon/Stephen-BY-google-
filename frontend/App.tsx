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
import {
  getRouteForTab,
  getTabForPath,
  isStudentDashboardPath,
  navigateTo,
  normalizePathname,
  usePathname,
} from './utils/appRoutes';

const isSuperAdminRoute = (pathname: string): boolean => {
  const clean = normalizePathname(pathname);
  return (
    clean === '/superadmin' ||
    clean.startsWith('/superadmin/') ||
    clean === '/super-admin' ||
    clean.startsWith('/super-admin/')
  );
};

const isOrgSpaceRoute = (pathname: string): boolean => {
  const clean = normalizePathname(pathname);
  return (
    clean === '/org-space' ||
    clean.startsWith('/org-space/') ||
    clean === '/orgspace' ||
    clean.startsWith('/orgspace/') ||
    clean === '/coaching' ||
    clean.startsWith('/coaching/')
  );
};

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
  const currentPath = usePathname();
  const [showDashboard, setShowDashboard] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return isStudentDashboardPath(window.location.pathname);
  });
  const [initialView, setInitialView] = useState<string>(() => {
    if (typeof window === 'undefined') return 'sandbox';
    return getTabForPath(window.location.pathname) || 'sandbox';
  });
  const [sessionChecked, setSessionChecked] = useState(false);
  const [isHandlingAuthCallback, setIsHandlingAuthCallback] = useState(() => {
    if (typeof window === 'undefined') return false;
    const p = window.location.pathname;
    const s = window.location.search;
    const h = window.location.hash;
    return p.startsWith('/auth/callback') || s.includes('code=') || s.includes('error=') || h.includes('access_token=');
  });
  const [spaceCode, setSpaceCode] = useState('');
  const [isSuperAdmin, setIsSuperAdmin] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return isSuperAdminRoute(window.location.pathname);
  });
  const [isOrgManager, setIsOrgManager] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return isOrgSpaceRoute(window.location.pathname);
  });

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
          const isOrgPath =
            Boolean(resolvedNext && isOrgSpaceRoute(resolvedNext)) || isOrgSpaceRoute(curPath);
          const isSuperAdminPath =
            Boolean(resolvedNext && isSuperAdminRoute(resolvedNext)) || isSuperAdminRoute(curPath);

          if (pendingInviteToken && !isOrgPath && !isSuperAdminPath) {
            const joinUrl = `/join-org?token=${encodeURIComponent(pendingInviteToken)}`;
            navigateTo(joinUrl, { replace: true });
          } else {
            const targetPath = isSuperAdminPath
              ? resolvedNext && isSuperAdminRoute(resolvedNext)
                ? resolvedNext
                : '/superadmin'
              : isOrgPath
                ? resolvedNext && isOrgSpaceRoute(resolvedNext)
                  ? resolvedNext
                  : '/org-space'
                : resolvedNext || '/';
            navigateTo(targetPath, { replace: true });
            if (isSuperAdminPath) {
              setIsSuperAdmin(true);
            } else if (isOrgPath) {
              setIsOrgManager(true);
            } else {
              if (isStudentDashboardPath(targetPath)) {
                setInitialView(getTabForPath(targetPath) || 'sandbox');
              }
              setShowDashboard(true);
            }
          }
          toast.success('Signed in with Google');
        } else if (result.error) {
          console.error('[AUTH_CALLBACK] OAuth error:', result.error);
          toast.error(`Google Sign-In failed: ${result.error}`);
          navigateTo('/login', { replace: true });
        } else {
          navigateTo('/', { replace: true });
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
    if (isSuperAdminRoute(path)) {
      setIsSuperAdmin(true);
    }
    if (isStudentDashboardPath(path)) {
      setShowDashboard(true);
      setInitialView(getTabForPath(path) || 'sandbox');
    }
    if (isOrgSpaceRoute(path)) {
      setIsOrgManager(true);
    }
    localStorage.removeItem('stephen_active_tenant_session');
  }, []);

  useEffect(() => {
    const clean = normalizePathname(currentPath);
    setIsSuperAdmin(isSuperAdminRoute(clean));
    setIsOrgManager(isOrgSpaceRoute(clean));
    if (isStudentDashboardPath(clean)) {
      const tab = getTabForPath(clean);
      if (tab) {
        setInitialView(tab);
      }
      setShowDashboard(true);
    } else if (clean === '/' && !isAuthenticated) {
      setShowDashboard(false);
    }
  }, [currentPath, isAuthenticated]);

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
        const curPath = normalizePathname(window.location.pathname);
        if (storedNext && isOrgSpaceRoute(storedNext)) {
          sessionStorage.removeItem(POST_AUTH_REDIRECT_KEY);
          navigateTo(storedNext, { replace: true });
          setIsOrgManager(true);
        } else if (storedNext && isSuperAdminRoute(storedNext)) {
          sessionStorage.removeItem(POST_AUTH_REDIRECT_KEY);
          navigateTo(storedNext, { replace: true });
          setIsSuperAdmin(true);
        } else if (isOrgSpaceRoute(curPath) || isSuperAdminRoute(curPath)) {
          // Preserve deep /org-space/* and /superadmin/* routes without overwriting
        } else if (isStudentDashboardPath(curPath)) {
          setInitialView(getTabForPath(curPath) || 'sandbox');
          setShowDashboard(true);
        } else if (curPath === '/') {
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
    const normalizedView = view === 'add_content' ? 'sandbox' : view;
    const targetRoute = getRouteForTab(normalizedView);
    if (targetRoute && !targetRoute.startsWith('#')) {
      navigateTo(targetRoute);
    }
    setInitialView(normalizedView);
    setShowDashboard(true);
  };

  const handleAuthNavigation = (type: AuthType) => {
    const target = type === 'signup' ? '/signup' : '/login';
    navigateTo(target);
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
    navigateTo('/');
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
          navigateTo('/');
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
            navigateTo('/');
          }}
          onGoInstitutionLogin={() => {
            navigateTo('/institution/login');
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
          navigateTo('/org-space');
          setIsOrgManager(true);
        }}
        onSwitchToStudent={() => {
          navigateTo('/login');
        }}
        onExit={() => {
          navigateTo('/');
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
            navigateTo('/login');
          }}
          onJoined={() => {
            setInitialView('sandbox');
            setShowDashboard(true);
            navigateTo('/overview');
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
            navigateTo(joinUrl);
            return;
          }
          handleAuthSuccess(email, '');
        }}
        onExit={() => {
          navigateTo('/');
        }}
        onSwitchToInstitution={() => {
          navigateTo('/institution/login');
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
            navigateTo(path);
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
            navigateTo(path);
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
            navigateTo(path);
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
            navigateTo(path);
          }}
          subPath={currentPath}
        />
      </div>
    );
  }

  const handleOrgAccess = () => {
    navigateTo('/org-space');
    setIsOrgManager(true);
  };

  if (isOrgManager || isOrgSpaceRoute(currentPath)) {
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
              navigateTo('/org-space');
              setIsOrgManager(true);
            }}
            onSwitchToStudent={() => {
              setIsOrgManager(false);
              navigateTo('/login');
            }}
            onExit={() => {
              setIsOrgManager(false);
              navigateTo('/');
            }}
          />
          <Toaster position="bottom-right" />
        </>
      );
    }

    const cleanOrgPath = normalizePathname(currentPath);
    const isCoachingEval =
      cleanOrgPath === '/coaching/evaluations' || cleanOrgPath.startsWith('/coaching');
    return (
      <div className="w-screen h-screen overflow-hidden bg-canvas text-neutral-200 font-sans">
        <OrgSpaceView
          onExit={() => {
            setIsOrgManager(false);
            if (isAuthenticated) {
              setInitialView('sandbox');
              setShowDashboard(true);
              navigateTo('/overview');
            } else {
              setShowDashboard(false);
              navigateTo('/');
            }
          }}
          initialSubView={isCoachingEval ? 'evaluation_studio' : 'overview_main'}
        />
        <Toaster position="bottom-right" />
      </div>
    );
  }

  if (isSuperAdmin || isSuperAdminRoute(currentPath)) {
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
                onExit={() => {
                  setShowDashboard(false);
                  navigateTo('/');
                }}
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
            navigateTo('/institution/login');
          }}
          onNavigate={(path) => {
            navigateTo(path);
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
