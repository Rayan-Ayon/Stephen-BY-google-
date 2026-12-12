import { API_BASE_URL, parseApiError } from '@/src/config/api';
import { supabase } from '@/lib/supabaseClient';
import {
    getActiveWorkspaceTag,
    getWorkspaceHeaders,
    getWorkspaceQueryParams,
} from '@/workspaceContext';

export interface ChatMessage {
    id?: string;
    role: 'user' | 'model' | 'assistant';
    content: string;
    timestamp?: string;
}

export interface ChatResponse {
    response: string;
    conversation_id: string;
    title: string;
    timestamp: string;
    is_off_topic: boolean;
}

export interface ConversationSummary {
    conversation_id: string;
    title: string;
    message_count: number;
    created_at: string;
    updated_at: string;
    last_message?: string;
}

export interface ConversationDetail {
    conversation_id: string;
    title: string;
    messages: ChatMessage[];
    created_at: string;
    updated_at: string;
}

const API_BASE = `${API_BASE_URL}/api/chatbot`;

async function getAuthHeaders(extra?: Record<string, string>): Promise<Record<string, string>> {
    const headers: Record<string, string> = {
        ...getWorkspaceHeaders(),
        ...(extra || {}),
    };
    try {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.access_token) {
            headers['Authorization'] = `Bearer ${session.access_token}`;
        }
    } catch {
        // ignore session lookup failure
    }
    return headers;
}

export async function sendChatMessage(
    message: string,
    conversationId?: string,
    history?: ChatMessage[],
    _userEmail?: string
): Promise<ChatResponse> {
    const wsTag = getActiveWorkspaceTag();
    const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetch(`${API_BASE}/chat`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
            message,
            conversation_id: conversationId,
            org_id: wsTag.org_id,
            workspace_scope: wsTag.workspace_scope,
            history: history?.map(h => ({
                id: h.id,
                role: h.role === 'assistant' ? 'model' : h.role,
                content: h.content,
                timestamp: h.timestamp,
            })),
        }),
    });

    if (!res.ok) {
        const parsed = await parseApiError(res, 'Chat error');
        throw new Error(parsed.message);
    }

    return await res.json();
}

export async function fetchConversations(_userEmail?: string): Promise<ConversationSummary[]> {
    const headers = await getAuthHeaders();
    const res = await fetch(`${API_BASE}/conversations?${getWorkspaceQueryParams()}`, {
        method: 'GET',
        headers,
    });

    if (!res.ok) {
        throw new Error(`Failed to load conversations: ${res.statusText}`);
    }

    return await res.json();
}

export async function fetchConversationDetails(conversationId: string): Promise<ConversationDetail> {
    const headers = await getAuthHeaders();
    const res = await fetch(`${API_BASE}/conversations/${encodeURIComponent(conversationId)}?${getWorkspaceQueryParams()}`, {
        method: 'GET',
        headers,
    });

    if (!res.ok) {
        throw new Error(`Failed to load conversation details: ${res.statusText}`);
    }

    return await res.json();
}

export async function deleteConversation(conversationId: string): Promise<boolean> {
    const headers = await getAuthHeaders();
    const res = await fetch(`${API_BASE}/conversations/${encodeURIComponent(conversationId)}?${getWorkspaceQueryParams()}`, {
        method: 'DELETE',
        headers,
    });

    return res.ok;
}

export async function clearAllConversations(_userEmail?: string): Promise<boolean> {
    const headers = await getAuthHeaders();
    const res = await fetch(`${API_BASE}/conversations/clear?${getWorkspaceQueryParams()}`, {
        method: 'POST',
        headers,
    });

    return res.ok;
}
