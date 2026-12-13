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

export type WritingTaskType = 'task2' | 'academic_task1' | 'gt_task1';
export type RewriterTargetBand = '8.5' | '9.0';

export interface CriterionDetail {
    score: number;
    feedback: string;
    fixes: string[];
}

export interface CriteriaScores {
    tr: CriterionDetail;
    cc: CriterionDetail;
    lr: CriterionDetail;
    gra: CriterionDetail;
}

export interface DiffChunk {
    type: 'unchanged' | 'removed' | 'added';
    text: string;
    explanation?: string;
}

export interface WritingDiagnosticResult {
    overall_band: number;
    criteria_scores: CriteriaScores;
    diff_chunks: DiffChunk[];
    band_9_full_text: string;
    high_yield_collocations: string[];
    lexical_index: number;
    complexity_ratio: number;
}

export interface ModelAnswerSection {
    section_key: string;
    title: string;
    text: string;
    highlight_type: 'overview' | 'thesis' | 'body' | 'conclusion' | string;
    examiner_notes: string;
}

export interface SyntacticAnnotation {
    feature: string;
    example: string;
    explanation: string;
}

export interface ModelAnswerResult {
    task_type: string;
    prompt_summary: string;
    extracted_data_trends: string[];
    sections: ModelAnswerSection[];
    why_scores_band_9: SyntacticAnnotation[];
    key_collocations: string[];
    full_text: string;
    word_count: number;
}

export type RewriterResultPayload =
    | {
          mode: 'diagnostic';
          data: WritingDiagnosticResult;
          taskType: WritingTaskType;
          targetBand: string;
      }
    | {
          mode: 'model';
          data: ModelAnswerResult;
          taskType: WritingTaskType;
          targetBand: string;
      };

export interface SendChatOptions {
    model?: string;
    tool?: string | null;
    attachmentsMeta?: Array<{ name: string; kind: string; mimeType: string }>;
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

export class ChatbotApiError extends Error {
    status: number;
    code: string;
    isQuotaOrSuspension: boolean;

    constructor(message: string, status = 500, code = '', isQuotaOrSuspension = false) {
        super(message);
        this.name = 'ChatbotApiError';
        this.status = status;
        this.code = code;
        this.isQuotaOrSuspension = isQuotaOrSuspension;
    }
}

export async function sendChatMessage(
    message: string,
    conversationId?: string,
    history?: ChatMessage[],
    _userEmail?: string,
    signal?: AbortSignal,
    options?: SendChatOptions
): Promise<ChatResponse> {
    const wsTag = getActiveWorkspaceTag();
    const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
    const payload: Record<string, unknown> = {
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
    };

    if (options?.model && options.model !== 'auto') {
        payload.model_preference = options.model;
    }
    if (options?.tool) {
        payload.active_tool = options.tool;
    }
    if (options?.attachmentsMeta && options.attachmentsMeta.length > 0) {
        payload.attachments = options.attachmentsMeta;
    }

    const res = await fetch(`${API_BASE}/chat`, {
        method: 'POST',
        headers,
        signal,
        body: JSON.stringify(payload),
    });

    if (!res.ok) {
        const parsed = await parseApiError(res, 'Chat error');
        throw new ChatbotApiError(
            parsed.message,
            parsed.status,
            parsed.code,
            parsed.isQuotaOrSuspension
        );
    }

    return await res.json();
}

export async function runWritingDiagnostic(params: {
    essay_text: string;
    task_type?: WritingTaskType;
    target_band?: RewriterTargetBand;
    prompt_text?: string | null;
    signal?: AbortSignal;
}): Promise<WritingDiagnosticResult> {
    const wsTag = getActiveWorkspaceTag();
    const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetch(`${API_BASE_URL}/api/ielts/writing/diagnostic`, {
        method: 'POST',
        headers,
        signal: params.signal,
        body: JSON.stringify({
            essay_text: params.essay_text,
            task_type: params.task_type || 'task2',
            target_band: params.target_band || '8.5',
            prompt_text: params.prompt_text ?? null,
            org_id: wsTag.org_id,
            workspace_scope: wsTag.workspace_scope,
        }),
    });

    if (!res.ok) {
        const parsed = await parseApiError(res, 'Writing diagnostic failed');
        throw new ChatbotApiError(
            parsed.message,
            parsed.status,
            parsed.code,
            parsed.isQuotaOrSuspension
        );
    }

    return await res.json();
}

export async function runWritingGenerateModel(params: {
    task_type?: WritingTaskType;
    prompt_text: string;
    image_base64?: string | null;
    target_band?: RewriterTargetBand;
    signal?: AbortSignal;
}): Promise<ModelAnswerResult> {
    const wsTag = getActiveWorkspaceTag();
    const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetch(`${API_BASE_URL}/api/ielts/writing/generate-model`, {
        method: 'POST',
        headers,
        signal: params.signal,
        body: JSON.stringify({
            task_type: params.task_type || 'task2',
            prompt_text: params.prompt_text,
            image_base64: params.image_base64 ?? null,
            target_band: params.target_band || '9.0',
            org_id: wsTag.org_id,
            workspace_scope: wsTag.workspace_scope,
        }),
    });

    if (!res.ok) {
        const parsed = await parseApiError(res, 'Model answer generation failed');
        throw new ChatbotApiError(
            parsed.message,
            parsed.status,
            parsed.code,
            parsed.isQuotaOrSuspension
        );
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
