import React, { useCallback, useEffect, useMemo, useState } from 'react';

export const NAVIGATE_EVENT = 'stephen:navigate';

export const STUDENT_TAB_TO_PATH: Record<string, string> = {
  sandbox: '/overview',
  overview: '/overview',
  dashboard: '/overview',
  workspace_overview: '/workspace-overview',
  study_plan: '/study-plan',
  full_cambridge_mock: '/mock-tests/full',
  full_mock_test: '/mock-tests/full',
  mock_tests: '/mock-tests/full',
  speaking_studio: '/mock-tests/speaking',
  listening_engine: '/mock-tests/listening',
  reading_hub: '/mock-tests/reading',
  writing_lab: '/mock-tests/writing',
  writing_lab_overview: '/mock-tests/writing',
  task2_checker: '/mock-tests/writing',
  task1_academic: '/mock-tests/writing',
  task1_general: '/mock-tests/writing',
  part_practice: '/part-practice',
  ai_speaking_partner: '/ai-speaking',
  ai_rewriter: '/rewriter',
  ai_ielts_chatbot: '/chatbot',
  free_content_library: '/library',
  content_library: '/library',
  'content-library': '/library',
  my_reports: '/reports',
  ielts_dashboard: '/reports',
  ielts_evaluation: '/reports',
  leaderboard: '/leaderboard',
  streaks: '/streaks',
  spaced_repetition: '/spaced-repetition',
  student_portal: '/student-portal',
  community: '/cohort/community',
  portal_community: '/cohort/community',
  add_content: '/add-content',
  projects: '/projects',
  speak_ui_restore: '/speak-ui-restore',
  learning_methods_1: '/learning-method',
  support: '/support',
  chrome_extension: '/chrome-extension',
  invite_earn: '/invite-earn',
  profile_workspace: '/profile',
  profile: '/profile',
  history: '/history',
  pricing: '/plans',
  updates: '/updates',
  subscriptions: '/subscriptions',
  debate: '/debate',
  add_courses: '/add-courses',
  competitions: '/competitions',
  consult_professors: '/consult',
  edgram: '/edgram',
  discover: '/discover',
  tracker: '/tracker',
  research_lab: '/research-lab',
};

const PATH_TO_STUDENT_TAB: Record<string, string> = {
  '/overview': 'sandbox',
  '/workspace-overview': 'workspace_overview',
  '/study-plan': 'study_plan',
  '/mock-tests/full': 'full_cambridge_mock',
  '/mock-tests/speaking': 'speaking_studio',
  '/mock-tests/listening': 'listening_engine',
  '/mock-tests/reading': 'reading_hub',
  '/mock-tests/writing': 'writing_lab',
  '/ielts/reading': 'reading_hub',
  '/reading': 'reading_hub',
  '/part-practice': 'part_practice',
  '/ai-speaking': 'ai_speaking_partner',
  '/speaking': 'ai_speaking_partner',
  '/rewriter': 'ai_rewriter',
  '/chatbot': 'ai_ielts_chatbot',
  '/library': 'free_content_library',
  '/reports': 'my_reports',
  '/leaderboard': 'leaderboard',
  '/streaks': 'streaks',
  '/spaced-repetition': 'spaced_repetition',
  '/student-portal': 'student_portal',
  '/cohort': 'community',
  '/community': 'community',
  '/portal/community': 'community',
  '/add-content': 'add_content',
  '/projects': 'projects',
  '/speak-ui-restore': 'speak_ui_restore',
  '/learning-method': 'learning_methods_1',
  '/support': 'support',
  '/chrome-extension': 'chrome_extension',
  '/invite-earn': 'invite_earn',
  '/profile': 'profile_workspace',
  '/history': 'history',
  '/plans': 'pricing',
  '/updates': 'updates',
  '/subscriptions': 'subscriptions',
  '/debate': 'debate',
  '/add-courses': 'add_courses',
  '/competitions': 'competitions',
  '/consult': 'consult_professors',
  '/edgram': 'edgram',
  '/discover': 'discover',
  '/tracker': 'tracker',
  '/research-lab': 'research_lab',
};

export const COHORT_TABS = [
  'community',
  'classroom',
  'calendar',
  'members',
  'leaderboards',
  'about',
  'discover',
] as const;

export const SUPERADMIN_TABS = [
  'overview',
  'requests',
  'organizations',
  'students',
  'admins',
  'audit-logs',
] as const;

export const ORG_SPACE_TABS = [
  'overview',
  'roster',
  'evaluations',
  'community',
  'team',
  'knowledge',
  'telemetry',
] as const;

export function normalizePathname(pathname: string): string {
  const clean = (pathname || '/').split('?')[0].split('#')[0];
  if (clean.length > 1 && clean.endsWith('/')) {
    return clean.slice(0, -1);
  }
  return clean || '/';
}

export function getRouteForTab(tabId: string): string {
  if (!tabId) return '/overview';
  if (tabId.startsWith('space_')) {
    return `/spaces/${encodeURIComponent(tabId.slice('space_'.length))}`;
  }
  if (tabId === 'landing') return '/';
  if (tabId === 'settings') return '#settings';
  if (tabId === 'feedback') return '#feedback';
  if (tabId === 'quick_guide') return '#quick-guide';
  if (tabId === 'contact_us') return '#contact-us';
  return STUDENT_TAB_TO_PATH[tabId] || '/overview';
}

export function getTabForPath(pathname: string): string | null {
  const clean = normalizePathname(pathname);
  if (clean.startsWith('/cohort')) return 'community';
  if (clean.startsWith('/portal/community')) return 'community';
  if (clean.startsWith('/spaces/')) {
    const spaceId = decodeURIComponent(clean.slice('/spaces/'.length).split('/')[0] || '');
    return spaceId ? `space_${spaceId}` : 'sandbox';
  }
  if (clean.startsWith('/ielts') || clean.startsWith('/reading')) {
    return 'reading_hub';
  }
  if (clean in PATH_TO_STUDENT_TAB) {
    return PATH_TO_STUDENT_TAB[clean];
  }
  return null;
}

export function isStudentDashboardPath(pathname: string): boolean {
  const clean = normalizePathname(pathname);
  if (clean === '/') return false;
  return getTabForPath(clean) !== null;
}

export function navigateTo(path: string, options?: { replace?: boolean }): void {
  if (typeof window === 'undefined') return;
  if (!path || path.startsWith('#')) return;
  const current = `${window.location.pathname}${window.location.search}`;
  if (current === path) {
    window.dispatchEvent(new Event(NAVIGATE_EVENT));
    return;
  }
  if (options?.replace) {
    window.history.replaceState({}, '', path);
  } else {
    window.history.pushState({}, '', path);
  }
  window.dispatchEvent(new Event(NAVIGATE_EVENT));
}

export function usePathname(): string {
  const [pathname, setPathname] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.pathname : '/'
  );

  useEffect(() => {
    const sync = () => setPathname(window.location.pathname);
    window.addEventListener('popstate', sync);
    window.addEventListener(NAVIGATE_EVENT, sync);
    return () => {
      window.removeEventListener('popstate', sync);
      window.removeEventListener(NAVIGATE_EVENT, sync);
    };
  }, []);

  return pathname;
}

export function usePathSubTab<T extends string>(
  basePath: string,
  validTabs: readonly T[],
  defaultTab: T,
  options?: { preserveSearch?: boolean; aliases?: readonly string[] }
): [T, (tab: T, replace?: boolean) => void, (tab: T) => string] {
  const pathname = usePathname();
  const normalizedBase = normalizePathname(basePath);
  const preserveSearch = Boolean(options?.preserveSearch);
  const allBases = useMemo(
    () => [normalizedBase, ...(options?.aliases || []).map(normalizePathname)],
    [normalizedBase, options?.aliases]
  );

  const activeTab = useMemo<T>(() => {
    const clean = normalizePathname(pathname);
    for (const base of allBases) {
      if (clean === base) return defaultTab;
      if (clean.startsWith(`${base}/`)) {
        const seg = clean.slice(base.length + 1).split('/')[0] as T;
        if (validTabs.includes(seg)) {
          return seg;
        }
        return defaultTab;
      }
    }
    return defaultTab;
  }, [pathname, allBases, validTabs, defaultTab]);

  const getTabHref = useCallback(
    (tab: T): string => {
      const targetPath = `${normalizedBase}/${tab}`;
      if (preserveSearch && typeof window !== 'undefined' && window.location.search) {
        return `${targetPath}${window.location.search}`;
      }
      return targetPath;
    },
    [normalizedBase, preserveSearch]
  );

  const setActiveTab = useCallback(
    (tab: T, replace: boolean = false) => {
      navigateTo(getTabHref(tab), { replace });
    },
    [getTabHref]
  );

  return [activeTab, setActiveTab, getTabHref];
}

export interface AppLinkProps extends Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  href: string;
  replace?: boolean;
  onBeforeNavigate?: () => boolean | void;
}

export const AppLink: React.FC<AppLinkProps> = ({
  href,
  replace,
  onClick,
  onBeforeNavigate,
  children,
  ...rest
}) => {
  const handleClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (onClick) {
      onClick(e);
    }
    if (e.defaultPrevented) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
      return;
    }
    if (onBeforeNavigate && onBeforeNavigate() === false) {
      e.preventDefault();
      return;
    }
    e.preventDefault();
    if (!href.startsWith('#')) {
      navigateTo(href, { replace });
    }
  };

  return React.createElement('a', { href, onClick: handleClick, ...rest }, children);
};
