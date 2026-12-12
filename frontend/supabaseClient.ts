import { createClient } from '@supabase/supabase-js';
import type { Database } from './types/supabase';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error('Missing Supabase environment variables in .env.local');
}

export const supabase = createClient<Database>(supabaseUrl, supabaseAnonKey, {
    auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
    },
});

export const POST_AUTH_REDIRECT_KEY = 'stephen_post_auth_redirect';

export interface OAuthCallbackResult {
    handled: boolean;
    authenticated: boolean;
    nextPath?: string;
    error?: string;
}

function readNextRedirect(searchParams: URLSearchParams, currentPathname: string): string | undefined {
    const queryNext = searchParams.get('next')?.trim();
    if (queryNext && queryNext.startsWith('/') && !queryNext.startsWith('//') && !queryNext.startsWith('/auth/callback')) {
        return queryNext;
    }
    try {
        const stored = sessionStorage.getItem(POST_AUTH_REDIRECT_KEY)?.trim();
        if (stored && stored.startsWith('/') && !stored.startsWith('//') && !stored.startsWith('/auth/callback')) {
            return stored;
        }
    } catch {}
    if (currentPathname.startsWith('/org-space')) return '/org-space';
    if (currentPathname === '/super-admin' || currentPathname.startsWith('/superadmin')) return '/superadmin';
    return undefined;
}

/**
 * Handles Supabase OAuth redirects (/auth/callback, PKCE ?code=..., or #access_token=...)
 * without double-exchanging a PKCE code already consumed by detectSessionInUrl.
 */
export async function completeOAuthCallback(): Promise<OAuthCallbackResult> {
    if (typeof window === 'undefined') {
        return { handled: false, authenticated: false };
    }

    const url = new URL(window.location.href);
    const searchParams = url.searchParams;
    const hashParams = new URLSearchParams(url.hash.startsWith('#') ? url.hash.slice(1) : url.hash);

    const isCallbackPath = url.pathname === '/auth/callback' || url.pathname.startsWith('/auth/callback');
    const code = searchParams.get('code');
    const hasHashToken = hashParams.has('access_token') || hashParams.has('refresh_token');
    const oauthError =
        searchParams.get('error_description') ||
        searchParams.get('error') ||
        hashParams.get('error_description') ||
        hashParams.get('error');

    if (!isCallbackPath && !code && !hasHashToken && !oauthError) {
        return { handled: false, authenticated: false };
    }

    if (oauthError) {
        return { handled: true, authenticated: false, error: oauthError };
    }

    try {
        const nextPath = readNextRedirect(searchParams, url.pathname);
        // First wait for supabase-js detectSessionInUrl initialization to settle
        const { data: initialData, error: sessionErr } = await supabase.auth.getSession();
        if (initialData?.session) {
            return { handled: true, authenticated: true, nextPath };
        }

        // Fallback explicit PKCE exchange if code was not yet consumed
        if (code) {
            const { data: exchangeData, error: exchangeErr } = await supabase.auth.exchangeCodeForSession(code);
            if (exchangeErr) {
                return { handled: true, authenticated: false, error: exchangeErr.message };
            }
            return { handled: true, authenticated: !!exchangeData?.session, nextPath };
        }

        if (sessionErr) {
            return { handled: true, authenticated: false, error: sessionErr.message };
        }

        return { handled: true, authenticated: false, nextPath };
    } catch (err: any) {
        return {
            handled: true,
            authenticated: false,
            error: getAuthErrorMessage(err),
        };
    }
}

function isNetworkError(err: any): boolean {
    if (!err) return false;
    if (err instanceof TypeError) return true;
    const msg = String(err?.message || err || '').toLowerCase();
    return (
        msg.includes('failed to fetch') ||
        msg.includes('fetch failed') ||
        msg.includes('networkerror') ||
        msg.includes('network error') ||
        msg.includes('cannot connect') ||
        msg.includes('load failed')
    );
}

export function getAuthErrorMessage(err: any): string {
    if (isNetworkError(err)) return 'Network Error: Cannot connect to backend server';
    const code = err?.code;
    switch (code) {
        case 'invalid_credentials':
            return 'Invalid email or password.';
        case 'user_already_exists':
            return 'An account with this email already exists.';
        case 'email_not_confirmed':
            return 'Please confirm your email address before signing in.';
        case 'weak_password':
            return 'Password is too weak. Use at least 6 characters.';
        case 'validation_failed':
            return 'Please enter a valid email address and password.';
        default:
            break;
    }
    if (typeof err?.message === 'string' && err.message) return err.message;
    return 'An authentication error occurred. Please try again.';
}