import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { supabase } from './supabaseClient';
import {
  getMyWorkspaces,
  submitJoinRequest,
  type JoinedWorkspace,
} from './services/orgService';

export interface Workspace {
  id: string;
  type: 'individual' | 'enterprise';
  name: string;
  code?: string;
  batchId?: string | null;
  batchName?: string | null;
  role?: string;
}

export const INDIVIDUAL_WORKSPACE: Workspace = {
  id: 'personal',
  type: 'individual',
  name: 'Personal Sandbox',
};

const ACTIVE_WORKSPACE_KEY = 'stephen_active_workspace';
export const WORKSPACES_UPDATED_EVENT = 'stephen_workspaces_updated';

function mapJoinedToWorkspace(jw: JoinedWorkspace): Workspace {
  return {
    id: jw.org_id,
    type: 'enterprise',
    name: jw.org_name,
    batchId: jw.batch_id ?? null,
    batchName: jw.batch_name ?? null,
    role: jw.role,
  };
}

/**
 * Pure helper for service layers (telemetryEgress, writingEvaluationService,
 * partPracticeHistoryService, exams) to tag every saved student submission
 * strictly with the currently active workspace.
 */
export function getActiveWorkspaceTag(): {
  org_id: string | null;
  workspace_scope: 'personal' | 'enterprise';
} {
  if (typeof window === 'undefined') {
    return { org_id: null, workspace_scope: 'personal' };
  }
  try {
    const raw = localStorage.getItem(ACTIVE_WORKSPACE_KEY);
    if (!raw) return { org_id: null, workspace_scope: 'personal' };
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      parsed.type === 'enterprise' &&
      typeof parsed.id === 'string' &&
      parsed.id.length > 0 &&
      parsed.id !== 'personal' &&
      parsed.id !== 'farmgate' &&
      parsed.id !== 'farmgate_exec'
    ) {
      return { org_id: parsed.id, workspace_scope: 'enterprise' };
    }
  } catch {
    // fallback to personal
  }
  return { org_id: null, workspace_scope: 'personal' };
}

export function getWorkspaceStorageSuffix(): string {
  const tag = getActiveWorkspaceTag();
  return tag.workspace_scope === 'enterprise' && tag.org_id
    ? `org_${tag.org_id}`
    : 'personal';
}

export function getWorkspaceScopedStorageKey(baseKey: string): string {
  return `${baseKey}::${getWorkspaceStorageSuffix()}`;
}

export function getWorkspaceHeaders(): Record<string, string> {
  const tag = getActiveWorkspaceTag();
  const headers: Record<string, string> = {
    'X-Workspace-Scope': tag.workspace_scope,
  };
  if (tag.org_id) {
    headers['X-Org-Id'] = tag.org_id;
  }
  return headers;
}

export function getWorkspaceQueryParams(): string {
  const tag = getActiveWorkspaceTag();
  return tag.org_id
    ? `workspace_scope=${tag.workspace_scope}&org_id=${encodeURIComponent(tag.org_id)}`
    : `workspace_scope=${tag.workspace_scope}`;
}

export function applySupabaseWorkspaceFilter<T extends { eq: (col: string, val: any) => T; is: (col: string, val: any) => T }>(
  query: T
): T {
  const tag = getActiveWorkspaceTag();
  if (tag.workspace_scope === 'enterprise' && tag.org_id) {
    return query.eq('org_id', tag.org_id).eq('workspace_scope', 'enterprise');
  }
  return query.is('org_id', null);
}

function readStoredActive(): Workspace {
  if (typeof window === 'undefined') return INDIVIDUAL_WORKSPACE;
  try {
    const stored = localStorage.getItem(ACTIVE_WORKSPACE_KEY);
    if (stored) {
      const parsed = JSON.parse(stored);
      if (
        parsed &&
        parsed.type === 'enterprise' &&
        typeof parsed.id === 'string' &&
        parsed.id !== 'personal' &&
        parsed.id !== 'farmgate' &&
        parsed.id !== 'farmgate_exec' &&
        parsed.id !== 'buet_grid'
      ) {
        return parsed;
      }
    }
  } catch {
    // ignore corrupt cache
  }
  return INDIVIDUAL_WORKSPACE;
}

interface WorkspaceContextValue {
  activeWorkspace: Workspace;
  activeWorkspaceKey: string;
  workspaces: Workspace[];
  loadingWorkspaces: boolean;
  isSwitchingWorkspace: boolean;
  setActiveWorkspace: (ws: Workspace) => void;
  refreshWorkspaces: () => Promise<void>;
  requestJoinWorkspace: (
    code: string,
    note: string
  ) => Promise<{ ok: boolean; orgName?: string; error?: string }>;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export const WorkspaceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [workspaces, setWorkspaces] = useState<Workspace[]>([INDIVIDUAL_WORKSPACE]);
  const [activeWorkspace, setActiveWorkspaceState] = useState<Workspace>(readStoredActive);
  const [loadingWorkspaces, setLoadingWorkspaces] = useState<boolean>(false);
  const [isSwitchingWorkspace, setIsSwitchingWorkspace] = useState<boolean>(false);
  const switchTimerRef = useRef<number | null>(null);

  const activeWorkspaceKey =
    activeWorkspace.type === 'enterprise' && activeWorkspace.id
      ? `org_${activeWorkspace.id}`
      : 'personal';

  const setActiveWorkspace = useCallback(
    (ws: Workspace) => {
      const targetKey = ws.type === 'enterprise' && ws.id ? `org_${ws.id}` : 'personal';
      const currentKey =
        activeWorkspace.type === 'enterprise' && activeWorkspace.id
          ? `org_${activeWorkspace.id}`
          : 'personal';

      if (targetKey !== currentKey) {
        if (switchTimerRef.current !== null) {
          window.clearTimeout(switchTimerRef.current);
        }
        setIsSwitchingWorkspace(true);
        switchTimerRef.current = window.setTimeout(() => {
          setIsSwitchingWorkspace(false);
          switchTimerRef.current = null;
        }, 320);
      }

      setActiveWorkspaceState(ws);
      try {
        localStorage.setItem(ACTIVE_WORKSPACE_KEY, JSON.stringify(ws));
        window.dispatchEvent(new CustomEvent(WORKSPACES_UPDATED_EVENT, { detail: ws }));
      } catch {
        // ignore storage quota errors
      }
    },
    [activeWorkspace]
  );

  useEffect(() => {
    return () => {
      if (switchTimerRef.current !== null) {
        window.clearTimeout(switchTimerRef.current);
      }
    };
  }, []);

  const refreshWorkspaces = useCallback(async () => {
    setLoadingWorkspaces(true);
    try {
      const { data } = await supabase.auth.getSession();
      if (!data.session) {
        setWorkspaces([INDIVIDUAL_WORKSPACE]);
        setActiveWorkspaceState(INDIVIDUAL_WORKSPACE);
        localStorage.setItem(ACTIVE_WORKSPACE_KEY, JSON.stringify(INDIVIDUAL_WORKSPACE));
        return;
      }

      const res = await getMyWorkspaces();
      const enterpriseList = (res.workspaces || []).map(mapJoinedToWorkspace);
      const nextList = [INDIVIDUAL_WORKSPACE, ...enterpriseList];
      setWorkspaces(nextList);

      setActiveWorkspaceState((current) => {
        if (current.id === INDIVIDUAL_WORKSPACE.id) return INDIVIDUAL_WORKSPACE;
        const stillJoined = enterpriseList.find((w) => w.id === current.id);
        const resolved = stillJoined || INDIVIDUAL_WORKSPACE;
        try {
          localStorage.setItem(ACTIVE_WORKSPACE_KEY, JSON.stringify(resolved));
        } catch {}
        return resolved;
      });
    } catch {
      setWorkspaces([INDIVIDUAL_WORKSPACE]);
      setActiveWorkspaceState(INDIVIDUAL_WORKSPACE);
      try {
        localStorage.setItem(ACTIVE_WORKSPACE_KEY, JSON.stringify(INDIVIDUAL_WORKSPACE));
      } catch {}
    } finally {
      setLoadingWorkspaces(false);
    }
  }, []);

  useEffect(() => {
    refreshWorkspaces();
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(() => {
      refreshWorkspaces();
    });
    const onExternalRefresh = () => {
      refreshWorkspaces();
    };
    window.addEventListener('stephen_org_membership_changed', onExternalRefresh);
    return () => {
      subscription.unsubscribe();
      window.removeEventListener('stephen_org_membership_changed', onExternalRefresh);
    };
  }, [refreshWorkspaces]);

  const requestJoinWorkspace = useCallback(
    async (code: string, note: string) => {
      const cleanCode = code.trim();
      if (!cleanCode) {
        return { ok: false, error: 'Enter a valid join code.' };
      }
      try {
        const res = await submitJoinRequest({ code: cleanCode, note: note.trim() });
        return { ok: true, orgName: res.organization?.name || 'the institute' };
      } catch (err: any) {
        return { ok: false, error: err?.message || 'Unable to submit join request.' };
      }
    },
    []
  );

  const value: WorkspaceContextValue = {
    activeWorkspace,
    activeWorkspaceKey,
    workspaces,
    loadingWorkspaces,
    isSwitchingWorkspace,
    setActiveWorkspace,
    refreshWorkspaces,
    requestJoinWorkspace,
  };

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
};

export const useWorkspace = (): WorkspaceContextValue => {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error('useWorkspace must be used within a WorkspaceProvider');
  }
  return ctx;
};
