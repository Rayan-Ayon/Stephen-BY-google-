export interface SuperAdminInspectSession {
  orgId: string;
  orgName?: string;
  readOnly: boolean;
  startedAt: string;
}

export const INSPECT_SESSION_STORAGE_KEY = 'stephen_superadmin_inspect_session';
export const ORG_SPACE_SELECTED_ORG_KEY = 'stephen_org_space_selected_org_id';

export function getInspectUrlParams(): {
  inspectOrgId: string | null;
  fromSuperAdmin: boolean;
} {
  if (typeof window === 'undefined') {
    return { inspectOrgId: null, fromSuperAdmin: false };
  }
  try {
    const params = new URLSearchParams(window.location.search);
    const inspectOrgId = params.get('inspect_org')?.trim() || null;
    const fromSuperAdmin = params.get('from')?.trim() === 'superadmin';
    return {
      inspectOrgId: inspectOrgId && fromSuperAdmin ? inspectOrgId : null,
      fromSuperAdmin: Boolean(inspectOrgId && fromSuperAdmin),
    };
  } catch {
    return { inspectOrgId: null, fromSuperAdmin: false };
  }
}

export function getSuperAdminInspectSession(): SuperAdminInspectSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(INSPECT_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SuperAdminInspectSession>;
    if (!parsed || typeof parsed.orgId !== 'string' || !parsed.orgId.trim()) {
      return null;
    }
    return {
      orgId: parsed.orgId.trim(),
      orgName: typeof parsed.orgName === 'string' ? parsed.orgName : undefined,
      readOnly: parsed.readOnly !== false,
      startedAt: typeof parsed.startedAt === 'string' ? parsed.startedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function startSuperAdminInspectSession(
  orgId: string,
  orgName?: string,
  readOnly: boolean = true
): SuperAdminInspectSession {
  const session: SuperAdminInspectSession = {
    orgId: orgId.trim(),
    orgName,
    readOnly,
    startedAt: new Date().toISOString(),
  };
  if (typeof window !== 'undefined') {
    sessionStorage.setItem(INSPECT_SESSION_STORAGE_KEY, JSON.stringify(session));
    sessionStorage.setItem(ORG_SPACE_SELECTED_ORG_KEY, session.orgId);
  }
  return session;
}

export function updateSuperAdminInspectSession(
  patch: Partial<SuperAdminInspectSession>
): SuperAdminInspectSession | null {
  const current = getSuperAdminInspectSession();
  if (!current) return null;
  const next: SuperAdminInspectSession = {
    ...current,
    ...patch,
  };
  if (typeof window !== 'undefined') {
    sessionStorage.setItem(INSPECT_SESSION_STORAGE_KEY, JSON.stringify(next));
    if (next.orgId) {
      sessionStorage.setItem(ORG_SPACE_SELECTED_ORG_KEY, next.orgId);
    }
  }
  return next;
}

export function clearSuperAdminInspectSession(): void {
  if (typeof window === 'undefined') return;
  const existing = getSuperAdminInspectSession();
  sessionStorage.removeItem(INSPECT_SESSION_STORAGE_KEY);
  if (existing) {
    const selected = sessionStorage.getItem(ORG_SPACE_SELECTED_ORG_KEY);
    if (!selected || selected === existing.orgId) {
      sessionStorage.removeItem(ORG_SPACE_SELECTED_ORG_KEY);
    }
  }
}

/**
 * Enforces strict explicit entry semantics on /org-space:
 * - Inspection mode activates ONLY when entered via `/org-space?inspect_org=<id>&from=superadmin`.
 * - Direct `/org-space` navigation clears any stale inspection state and opens normal owner view.
 */
export function resolveOrgSpaceEntryMode(): {
  isExplicitInspect: boolean;
  inspectSession: SuperAdminInspectSession | null;
} {
  if (typeof window === 'undefined') {
    return { isExplicitInspect: false, inspectSession: null };
  }

  const { inspectOrgId, fromSuperAdmin } = getInspectUrlParams();
  if (fromSuperAdmin && inspectOrgId) {
    const existing = getSuperAdminInspectSession();
    const preserveReadOnly = existing && existing.orgId === inspectOrgId ? existing.readOnly : true;
    const session = startSuperAdminInspectSession(
      inspectOrgId,
      existing?.orgId === inspectOrgId ? existing.orgName : undefined,
      preserveReadOnly
    );
    return { isExplicitInspect: true, inspectSession: session };
  }

  // Direct visit to /org-space without explicit ?inspect_org=...&from=superadmin
  clearSuperAdminInspectSession();
  return { isExplicitInspect: false, inspectSession: null };
}

export function buildSuperAdminInspectUrl(orgId: string): string {
  return `/org-space/overview?inspect_org=${encodeURIComponent(orgId)}&from=superadmin`;
}

export function launchSuperAdminInspection(orgId: string, orgName?: string): void {
  if (typeof window === 'undefined') return;
  startSuperAdminInspectSession(orgId, orgName, true);
  window.history.pushState({}, '', buildSuperAdminInspectUrl(orgId));
  window.location.reload();
}
