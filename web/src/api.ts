import type {
  AuditLog,
  AuthResponse,
  ChatMessage,
  Conversation,
  MemoryItem,
  PendingAction,
  ProviderInfo,
  TodoItem,
  ToolCallRecord,
  UserInfo,
} from './types'

const TOKEN_KEY = 'jarvis_jwt_token'

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY)
}

export function setToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token)
  } else {
    localStorage.removeItem(TOKEN_KEY)
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken()
  const headers = new Headers(options.headers)
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json')
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`)
  }

  let resp: Response
  try {
    resp = await fetch(`/api${path}`, { ...options, headers })
  } catch {
    throw new Error('网络连接失败，请确认后端服务已启动后重试')
  }

  if (!resp.ok) {
    let msg = `请求失败 (${resp.status})`
    try {
      const data = await resp.json()
      if (data?.message) msg = data.message
      else if (data?.detail) msg = data.detail
    } catch {
      // ignore non-json error body
    }
    throw new Error(msg)
  }
  return resp.json() as Promise<T>
}

export const api = {
  health: () => request<{ status: string; aiService: Record<string, string> }>('/health'),
  register: (username: string, password: string, displayName: string) =>
    request<AuthResponse>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username, password, displayName }),
    }),
  login: (username: string, password: string) =>
    request<AuthResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),
  me: () => request<UserInfo>('/auth/me'),
  providers: () => request<ProviderInfo[]>('/providers'),
  conversations: () => request<Conversation[]>('/conversations'),
  messages: (convId: number) => request<ChatMessage[]>(`/conversations/${convId}/messages`),
  deleteConversation: (convId: number) =>
    request<{ status: string }>(`/conversations/${convId}`, { method: 'DELETE' }),
  todos: () => request<TodoItem[]>('/todos'),
  createTodo: (title: string, priority = 'MEDIUM') =>
    request<TodoItem>('/todos', { method: 'POST', body: JSON.stringify({ title, priority }) }),
  toggleTodo: (id: number) => request<TodoItem>(`/todos/${id}/toggle`, { method: 'POST' }),
  deleteTodo: (id: number) => request<{ status: string }>(`/todos/${id}`, { method: 'DELETE' }),
  memories: () => request<MemoryItem[]>('/memories'),
  createMemory: (content: string, category = 'preference') =>
    request<MemoryItem>('/memories', { method: 'POST', body: JSON.stringify({ content, category }) }),
  deleteMemory: (id: number) => request<{ status: string }>(`/memories/${id}`, { method: 'DELETE' }),
  pendingActions: () => request<PendingAction[]>('/actions/pending'),
  resolveAction: (id: number, approve: boolean) =>
    request<PendingAction>(`/actions/${id}/resolve`, {
      method: 'POST',
      body: JSON.stringify({ approve }),
    }),
  auditLogs: () => request<AuditLog[]>('/audit-logs'),
}

export interface StreamCallbacks {
  onConversation?: (data: { conversationId: number; title: string }) => void
  onToken?: (text: string) => void
  onTool?: (tool: ToolCallRecord) => void
  onDone?: (data: {
    conversationId: number
    conversationTitle: string
    reply: string
    provider: string
    model: string
    toolCalls: ToolCallRecord[]
    pendingActions: PendingAction[]
  }) => void
  onError?: (message: string) => void
}

export async function streamChat(
  body: { conversationId?: number; message: string; provider?: string },
  callbacks: StreamCallbacks,
): Promise<void> {
  const token = getToken()
  let resp: Response
  try {
    resp = await fetch('/api/chat/stream', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
    })
  } catch {
    throw new Error('网络连接失败，请确认后端服务已启动后重试')
  }

  if (!resp.ok || !resp.body) {
    let msg = `流式请求失败 (${resp.status})，请稍后重试`
    try {
      const data = await resp.json()
      if (data?.message) msg = data.message
      else if (data?.detail) msg = data.detail
    } catch {
      // ignore non-json error body
    }
    throw new Error(msg)
  }

  const reader = resp.body.getReader()
  const decoder = new TextDecoder('utf-8')
  let buffer = ''
  let receivedTerminalEvent = false

  const processBlock = (block: string) => {
    const lines = block.split(/\r?\n/)
    let eventName = 'message'
    const dataParts: string[] = []
    for (const line of lines) {
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim()
      } else if (line.startsWith('data:')) {
        dataParts.push(line.slice(5).trim())
      }
    }
    if (dataParts.length === 0) return
    const raw = dataParts.join('\n')
    try {
      const parsed = JSON.parse(raw)
      if (eventName === 'conversation') callbacks.onConversation?.(parsed)
      else if (eventName === 'token') callbacks.onToken?.(parsed.text || '')
      else if (eventName === 'tool') callbacks.onTool?.(parsed)
      else if (eventName === 'done') {
        receivedTerminalEvent = true
        callbacks.onDone?.(parsed)
      } else if (eventName === 'error') {
        receivedTerminalEvent = true
        callbacks.onError?.(parsed.message || '未知错误')
      }
    } catch {
      // ignore partial chunk
    }
  }

  while (true) {
    let readResult: ReadableStreamReadResult<Uint8Array>
    try {
      readResult = await reader.read()
    } catch {
      if (receivedTerminalEvent) break
      throw new Error('流式连接意外中断，未收到完整回复，请重试')
    }
    const { done, value } = readResult
    if (done) break
    buffer += decoder.decode(value, { stream: true })

    const blocks = buffer.split(/\r?\n\r?\n/)
    buffer = blocks.pop() || ''

    for (const block of blocks) {
      if (block.trim()) {
        processBlock(block)
      }
    }
  }

  buffer += decoder.decode()
  if (buffer.trim()) {
    for (const block of buffer.split(/\r?\n\r?\n/)) {
      if (block.trim()) {
        processBlock(block)
      }
    }
  }

  if (!receivedTerminalEvent) {
    throw new Error('流式连接意外中断，未收到完整回复，请重试')
  }
}
