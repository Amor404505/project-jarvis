export interface UserInfo {
  id: number
  username: string
  displayName: string
  role: string
}

export interface AuthResponse {
  token: string
  user: UserInfo
}

export interface ProviderInfo {
  name: string
  model: string
  configured: boolean
  active_by_default: boolean
}

export interface Conversation {
  id: number
  userId: number
  title: string
  createdAt: string
  updatedAt: string
}

export interface ToolCallRecord {
  tool_name: string
  risk_level: 'LOW' | 'SENSITIVE'
  arguments: Record<string, unknown>
  status: string
  result_summary: string
}

export interface ChatMessage {
  id: number
  conversationId: number
  role: 'user' | 'assistant' | 'system'
  content: string
  provider?: string
  model?: string
  toolCallsJson?: string
  createdAt: string
}

export interface TodoItem {
  id: number
  title: string
  priority: string
  completed: boolean
  createdAt: string
}

export interface MemoryItem {
  id: number
  category: string
  content: string
  createdAt: string
}

export interface PendingAction {
  id: number
  actionKey: string
  conversationId: number
  actionType: string
  description: string
  status: 'PENDING' | 'APPROVED' | 'REJECTED'
  createdAt: string
}

export interface AuditLog {
  id: number
  action: string
  riskLevel: string
  detail: string
  createdAt: string
}
