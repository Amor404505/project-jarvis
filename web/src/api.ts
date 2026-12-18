import type {
  AgentStepExecutionResult,
  AgentTaskCreateRequest,
  AgentTaskView,
  AgentToolConfigView,
  AgentToolUpdateRequest,
  AuditLog,
  AuthResponse,
  CameraDeviceView,
  CameraVisionPolicyView,
  ChatAgentTaskSummary,
  ChatMessage,
  ChatSendRequest,
  ChatSendResponse,
  Conversation,
  CreateFamilyResult,
  DeviceControlResult,
  EduChatMessageView,
  EduExerciseView,
  EduKnowledgeCardView,
  EduMistakeView,
  EduProfileView,
  EduQaResponse,
  EnergyOverviewView,
  FamilyEventView,
  FamilyInviteView,
  FamilyNotificationView,
  FamilyOverviewView,
  FloorPlanUploadResult,
  HaConfigUpdateRequest,
  HaConfigView,
  HaDiscoveredEntityView,
  HaProbeResult,
  HomeFloorPlanVersionDetailView,
  HomeFloorPlanVersionSummaryView,
  HomeFloorPlanView,
  KnowledgeBaseCreateRequest,
  KnowledgeBaseView,
  KnowledgeCitationView,
  KnowledgeDocumentView,
  KnowledgeSearchRequest,
  KnowledgeSearchResponse,
  LayeredMemoryUpsertRequest,
  LayeredMemoryView,
  MemoryItem,
  ModelBudgetStatusView,
  ModelProviderCreateRequest,
  ModelProviderUpdateRequest,
  ModelProviderView,
  ModelProvidersListResponse,
  ModelRoutingOverview,
  ModelRoutingPolicyUpdateRequest,
  ModelRoutingPolicyView,
  ModelTestResultView,
  ModelUsageOverview,
  PendingAction,
  PendingActionSummary,
  PluginView,
  ProviderInfo,
  RegisterPluginRequest,
  SceneActionSpec,
  SceneActivationResult,
  ScheduledActionView,
  SmartHomeDeviceView,
  SmartHomeOverviewView,
  SmartHomeRoomView,
  SmartHomeSceneView,
  StreamAgentTaskEvent,
  TodoItem,
  ToolCallRecord,
  UserInfo,
  VoiceStatusResponse,
  WsTicketResponse,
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
  if (!headers.has('Content-Type') && options.body && !(options.body instanceof FormData)) {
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
  createWsTicket: () => request<WsTicketResponse>('/auth/ws-ticket', { method: 'POST' }),
  voiceStatus: () => request<VoiceStatusResponse>('/voice/status'),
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

  // M2.5 同步对话（复用统一契约）
  sendChat: (body: ChatSendRequest) =>
    request<ChatSendResponse>('/chat', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  // T-018 / T-019 多模型托管、路由与用量审计
  modelProviders: () => request<ModelProvidersListResponse>('/models/providers'),
  createModelProvider: (body: ModelProviderCreateRequest) =>
    request<ModelProviderView>('/models/providers', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateModelProvider: (id: number, body: ModelProviderUpdateRequest) =>
    request<ModelProviderView>(`/models/providers/${id}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  toggleModelProvider: (id: number) =>
    request<ModelProviderView>(`/models/providers/${id}/toggle`, {
      method: 'PATCH',
    }),
  setDefaultModelProvider: (id: number) =>
    request<ModelProviderView>(`/models/providers/${id}/default`, {
      method: 'POST',
    }),
  deleteModelProvider: (id: number) =>
    request<{ status: string }>(`/models/providers/${id}`, {
      method: 'DELETE',
    }),
  testModelProvider: (id: number) =>
    request<ModelTestResultView>(`/models/providers/${id}/test`, {
      method: 'POST',
    }),
  modelRouting: () => request<ModelRoutingOverview>('/models/routing'),
  updateModelRouting: (sceneKey: string, body: ModelRoutingPolicyUpdateRequest) =>
    request<ModelRoutingPolicyView>(`/models/routing/${encodeURIComponent(sceneKey)}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  modelUsage: () => request<ModelUsageOverview>('/models/usage'),

  // T-020 知识库管理、文档与混合检索调试
  knowledgeBases: () => request<KnowledgeBaseView[]>('/knowledge/bases'),
  createKnowledgeBase: (body: KnowledgeBaseCreateRequest) =>
    request<KnowledgeBaseView>('/knowledge/bases', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  deleteKnowledgeBase: (id: number) =>
    request<{ status: string }>(`/knowledge/bases/${id}`, {
      method: 'DELETE',
    }),
  knowledgeDocuments: (kbId: number) =>
    request<KnowledgeDocumentView[]>(`/knowledge/bases/${kbId}/documents`),
  uploadKnowledgeDocument: (kbId: number, file: File) => {
    const formData = new FormData()
    formData.append('file', file)
    return request<KnowledgeDocumentView>(`/knowledge/bases/${kbId}/documents`, {
      method: 'POST',
      body: formData,
    })
  },
  reindexKnowledgeDocument: (docId: number) =>
    request<KnowledgeDocumentView>(`/knowledge/documents/${docId}/reindex`, {
      method: 'POST',
    }),
  deleteKnowledgeDocument: (docId: number) =>
    request<{ status: string }>(`/knowledge/documents/${docId}`, {
      method: 'DELETE',
    }),
  searchKnowledgeBase: (kbId: number, body: KnowledgeSearchRequest) =>
    request<KnowledgeSearchResponse>(`/knowledge/bases/${kbId}/search`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  // T-021 / T-022 Agent 任务控制面、工具配置与分层记忆
  agentTasks: () => request<AgentTaskView[]>('/agent/tasks'),
  agentTask: (id: number) => request<AgentTaskView>(`/agent/tasks/${id}`),
  createAgentTask: (body: AgentTaskCreateRequest) =>
    request<AgentTaskView>('/agent/tasks', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  executeAgentTask: (id: number, kbIds?: number[]) =>
    request<AgentTaskView>(`/agent/tasks/${id}/execute`, {
      method: 'POST',
      body: JSON.stringify(kbIds ? { kbIds } : {}),
    }),
  pauseAgentTask: (id: number) =>
    request<AgentTaskView>(`/agent/tasks/${id}/pause`, { method: 'POST' }),
  resumeAgentTask: (id: number) =>
    request<AgentTaskView>(`/agent/tasks/${id}/resume`, { method: 'POST' }),
  cancelAgentTask: (id: number) =>
    request<AgentTaskView>(`/agent/tasks/${id}/cancel`, { method: 'POST' }),
  retryAgentStep: (taskId: number, stepKey: string) =>
    request<AgentTaskView>(`/agent/tasks/${taskId}/steps/${encodeURIComponent(stepKey)}/retry`, {
      method: 'POST',
    }),
  tools: () => request<AgentToolConfigView[]>('/tools'),
  updateTool: (toolName: string, body: AgentToolUpdateRequest) =>
    request<AgentToolConfigView>(`/tools/${encodeURIComponent(toolName)}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  toggleTool: (toolName: string) =>
    request<AgentToolConfigView>(`/tools/${encodeURIComponent(toolName)}/toggle`, {
      method: 'PATCH',
    }),
  layeredMemories: (layer?: string, scopeRef?: string) => {
    const params = new URLSearchParams()
    if (layer) params.set('layer', layer)
    if (scopeRef) params.set('scopeRef', scopeRef)
    const qs = params.toString()
    return request<LayeredMemoryView[]>(`/memories/layered${qs ? `?${qs}` : ''}`)
  },
  upsertLayeredMemory: (body: LayeredMemoryUpsertRequest) =>
    request<LayeredMemoryView>('/memories/layered', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  deleteLayeredMemory: (id: number) =>
    request<{ status: string }>(`/memories/layered/${id}`, {
      method: 'DELETE',
    }),

  // M07 智能家居与 M08 3D 户型管理
  smartHomeOverview: () => request<SmartHomeOverviewView>('/smart-home/overview'),
  smartHomeRooms: () => request<SmartHomeRoomView[]>('/smart-home/rooms'),
  smartHomeDevices: (roomCode?: string) =>
    request<SmartHomeDeviceView[]>(
      roomCode ? `/smart-home/devices?roomCode=${encodeURIComponent(roomCode)}` : '/smart-home/devices',
    ),
  controlSmartHomeDevice: (
    deviceKey: string,
    command: Record<string, unknown>,
    source: string = 'WEB_UI',
  ) =>
    request<DeviceControlResult>(`/smart-home/devices/${encodeURIComponent(deviceKey)}/control`, {
      method: 'POST',
      body: JSON.stringify({ command, source }),
    }),
  createSmartHomeDevice: (body: Record<string, unknown>) =>
    request<SmartHomeDeviceView>('/smart-home/devices', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateSmartHomeDevice: (deviceKey: string, body: Record<string, unknown>) =>
    request<SmartHomeDeviceView>(`/smart-home/devices/${encodeURIComponent(deviceKey)}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  smartHomeScenes: () => request<SmartHomeSceneView[]>('/smart-home/scenes'),
  saveSmartHomeScene: (body: {
    sceneKey: string
    name: string
    description?: string
    icon?: string
    actions: SceneActionSpec[]
    enabled?: boolean
  }) =>
    request<SmartHomeSceneView>('/smart-home/scenes', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  deleteSmartHomeScene: (sceneKey: string) =>
    request<{ status: string }>(`/smart-home/scenes/${encodeURIComponent(sceneKey)}`, {
      method: 'DELETE',
    }),
  resetSmartHomeScene: (sceneKey: string) =>
    request<SmartHomeSceneView>(`/smart-home/scenes/${encodeURIComponent(sceneKey)}/reset`, {
      method: 'POST',
    }),
  smartHomeSchedules: (status?: string) =>
    request<ScheduledActionView[]>(
      status ? `/smart-home/schedules?status=${encodeURIComponent(status)}` : '/smart-home/schedules',
    ),
  createSmartHomeSchedule: (body: {
    targetType?: 'DEVICE' | 'SCENE'
    deviceKey?: string
    sceneKey?: string
    command?: Record<string, unknown>
    delaySeconds: number
    reason?: string
    source?: string
  }) =>
    request<ScheduledActionView>('/smart-home/schedules', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  cancelSmartHomeSchedule: (id: number) =>
    request<ScheduledActionView>(`/smart-home/schedules/${id}`, {
      method: 'DELETE',
    }),
  haDiscoveredEntities: () => request<HaDiscoveredEntityView[]>('/smart-home/ha-config/entities'),
  activateSmartHomeScene: (sceneKey: string, source = 'WEB_UI') =>
    request<SceneActivationResult>(
      `/smart-home/scenes/${encodeURIComponent(sceneKey)}/activate?source=${encodeURIComponent(source)}`,
      { method: 'POST' },
    ),
  smartHomeEnergy: () => request<EnergyOverviewView>('/smart-home/energy'),
  smartHomeCameras: () => request<CameraDeviceView[]>('/smart-home/cameras'),
  smartHomeHaConfig: () => request<HaConfigView>('/smart-home/ha-config'),
  updateSmartHomeHaConfig: (body: HaConfigUpdateRequest) =>
    request<HaConfigView>('/smart-home/ha-config', {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  testSmartHomeHa: () => request<HaProbeResult>('/smart-home/ha-config/test', { method: 'POST' }),
  syncSmartHomeHa: () => request<HaProbeResult>('/smart-home/ha-config/sync', { method: 'POST' }),
  floorPlans: () => request<HomeFloorPlanView[]>('/smart-home/floor-plans'),
  saveFloorPlan: (body: Record<string, unknown>) =>
    request<HomeFloorPlanView>('/smart-home/floor-plans', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  activateFloorPlan: (id: number) =>
    request<HomeFloorPlanView>(`/smart-home/floor-plans/${id}/activate`, { method: 'POST' }),
  floorPlanVersions: (id: number) =>
    request<HomeFloorPlanVersionSummaryView[]>(`/smart-home/floor-plans/${id}/versions`),
  floorPlanVersionDetail: (id: number, versionNo: number) =>
    request<HomeFloorPlanVersionDetailView>(`/smart-home/floor-plans/${id}/versions/${versionNo}`),
  restoreFloorPlanVersion: (id: number, versionNo: number) =>
    request<HomeFloorPlanView>(`/smart-home/floor-plans/${id}/versions/${versionNo}/restore`, { method: 'POST' }),
  updateFloorPlanDeviceBindings: (
    id: number,
    bindings: Array<{ deviceKey: string; roomCode?: string; position3d: Record<string, unknown> }>,
  ) =>
    request<SmartHomeDeviceView[]>(`/smart-home/floor-plans/${id}/device-bindings`, {
      method: 'PUT',
      body: JSON.stringify({ bindings }),
    }),
  uploadFloorPlanImage: (file: File) => {
    const formData = new FormData()
    formData.append('file', file)
    return request<FloorPlanUploadResult>('/smart-home/floor-plans/upload-image', {
      method: 'POST',
      body: formData,
    })
  },
  smartHomeEnergyHistory: () => request<Record<string, unknown>>('/smart-home/energy/history'),
  modelBudget: () => request<ModelBudgetStatusView>('/models/budget'),
  updateModelBudget: (body: Record<string, unknown>) =>
    request<ModelBudgetStatusView>('/models/budget', { method: 'PUT', body: JSON.stringify(body) }),
  familyEvents: () => request<FamilyEventView[]>('/family/events'),
  createFamilyEvent: (body: { title: string; category?: string; eventTime?: string; notes?: string }) =>
    request<FamilyEventView>('/family/events', { method: 'POST', body: JSON.stringify(body) }),
  completeFamilyEvent: (id: number) =>
    request<FamilyEventView>(`/family/events/${id}/complete`, { method: 'POST' }),
  deleteFamilyEvent: (id: number) =>
    request<{ status: string }>(`/family/events/${id}`, { method: 'DELETE' }),
  familyNotifications: () => request<FamilyNotificationView[]>('/family/notifications'),
  publishFamilyNotification: (body: { title: string; content: string }) =>
    request<FamilyNotificationView>('/family/notifications', { method: 'POST', body: JSON.stringify(body) }),
  markNotificationRead: (id: number) =>
    request<FamilyNotificationView>(`/family/notifications/${id}/read`, { method: 'POST' }),
  eduProfiles: () => request<EduProfileView[]>('/education/profiles'),
  createEduProfile: (body: {
    childName: string
    ageYears: number
    gradeLevel: string
    semester?: string
    dailyLimitMinutes: number
  }) =>
    request<EduProfileView>('/education/profiles', { method: 'POST', body: JSON.stringify(body) }),
  updateEduProfile: (
    id: number,
    body: {
      childName?: string
      ageYears?: number
      gradeLevel?: string
      semester?: string
      dailyLimitMinutes?: number
    },
  ) =>
    request<EduProfileView>(`/education/profiles/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  eduKnowledgeCards: (profileId: number, subject?: string) =>
    request<EduKnowledgeCardView[]>(
      subject && subject !== 'ALL'
        ? `/education/knowledge-cards?profileId=${profileId}&subject=${encodeURIComponent(subject)}`
        : `/education/knowledge-cards?profileId=${profileId}`,
    ),
  checkEduKnowledgeCard: (body: {
    profileId: number
    cardKey: string
    answer?: string
    completedTry?: boolean
  }) =>
    request<{
      correct: boolean
      completedTry: boolean
      starsEarned: number
      petStars: number
      petReaction: string
      feedback: string
    }>('/education/knowledge-cards/check', { method: 'POST', body: JSON.stringify(body) }),
  eduPetInteract: (profileId: number, action: 'THROW_BALL' | 'PET_HEAD' | 'FEED_TREAT' | 'TRICK_JUMP') =>
    request<{
      ok: boolean
      petStars: number
      petReaction: string
      speech: string
    }>('/education/pet/interact', { method: 'POST', body: JSON.stringify({ profileId, action }) }),
  eduQaHistory: (profileId: number) =>
    request<EduChatMessageView[]>(`/education/qa?profileId=${profileId}`),
  askEduQa: (profileId: number, question: string) =>
    request<EduQaResponse>('/education/qa', { method: 'POST', body: JSON.stringify({ profileId, question }) }),
  eduExercises: (profileId: number) =>
    request<EduExerciseView[]>(`/education/exercises?profileId=${profileId}`),
  generateEduExercise: (body: { profileId: number; subject: string }) =>
    request<EduExerciseView>('/education/exercises/generate', { method: 'POST', body: JSON.stringify(body) }),
  submitEduAnswer: (id: number, answer: string) =>
    request<EduExerciseView>(`/education/exercises/${id}/submit`, {
      method: 'POST',
      body: JSON.stringify({ answer, spentMinutes: 3 }),
    }),
  eduMistakes: (profileId: number) =>
    request<EduMistakeView[]>(`/education/mistakes?profileId=${profileId}`),
  markMistakeMastered: (id: number) =>
    request<EduMistakeView>(`/education/mistakes/${id}/mastered`, { method: 'POST' }),
  eduParentProgress: (profileId: number) =>
    request<Record<string, unknown>>(`/education/progress?profileId=${profileId}`),
  petVisionPolicy: (deviceKey: string) =>
    request<CameraVisionPolicyView>(`/vision/pet/policies/${encodeURIComponent(deviceKey)}`),
  updatePetVisionPolicy: (deviceKey: string, body: Partial<CameraVisionPolicyView>) =>
    request<CameraVisionPolicyView>(`/vision/pet/policies/${encodeURIComponent(deviceKey)}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  analyzePetVision: (deviceKey: string, frameHint = 'resting') =>
    request<Record<string, unknown>>(`/vision/pet/analyze/${encodeURIComponent(deviceKey)}`, {
      method: 'POST',
      body: JSON.stringify({ frame_hint: frameHint }),
    }),
  currentFamily: () => request<FamilyOverviewView>('/families/current'),
  createFamily: (body: { familyName: string; deploymentTier?: string }) =>
    request<CreateFamilyResult>('/families', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  createFamilyInvite: (body: { targetRole?: string; ttlHours?: number }) =>
    request<FamilyInviteView>('/families/invites', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  joinFamily: (inviteCode: string) =>
    request<CreateFamilyResult>('/families/join', {
      method: 'POST',
      body: JSON.stringify({ inviteCode }),
    }),
  updateFamilyMemberRole: (userId: number, role: string) =>
    request<FamilyOverviewView>(`/families/members/${userId}/role`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    }),
  plugins: () => request<PluginView[]>('/plugins'),
  registerPlugin: (body: RegisterPluginRequest) =>
    request<PluginView>('/plugins/register', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  togglePlugin: (pluginKey: string, enabled: boolean) =>
    request<PluginView>(`/plugins/${encodeURIComponent(pluginKey)}/toggle`, {
      method: 'PATCH',
      body: JSON.stringify({ enabled }),
    }),
  updatePluginConfig: (pluginKey: string, config: Record<string, unknown>) =>
    request<PluginView>(`/plugins/${encodeURIComponent(pluginKey)}/config`, {
      method: 'PATCH',
      body: JSON.stringify({ config }),
    }),
  uninstallPlugin: (pluginKey: string) =>
    request<{ status: string; pluginKey: string }>(`/plugins/${encodeURIComponent(pluginKey)}`, {
      method: 'DELETE',
    }),
}

export function subscribeSmartHomeEvents(
  onEvent: (eventName: string, payload: unknown) => void,
  onStatusChange?: (connected: boolean) => void,
): () => void {
  const controller = new AbortController()
  const token = getToken()
  let active = true

  async function connect() {
    try {
      const resp = await fetch('/api/smart-home/events', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        signal: controller.signal,
      })
      if (!resp.ok || !resp.body) {
        onStatusChange?.(false)
        return
      }
      onStatusChange?.(true)
      const reader = resp.body.getReader()
      const decoder = new TextDecoder('utf-8')
      let buffer = ''

      while (active) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        const blocks = buffer.split(/\r?\n\r?\n/)
        buffer = blocks.pop() || ''
        for (const block of blocks) {
          if (!block.trim()) continue
          let evtName = 'message'
          const dataLines: string[] = []
          for (const line of block.split(/\r?\n/)) {
            if (line.startsWith('event:')) evtName = line.slice(6).trim()
            else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim())
          }
          if (dataLines.length > 0) {
            try {
              onEvent(evtName, JSON.parse(dataLines.join('\n')))
            } catch {
              onEvent(evtName, dataLines.join('\n'))
            }
          }
        }
      }
    } catch {
      if (active) onStatusChange?.(false)
    }
  }

  void connect()
  return () => {
    active = false
    controller.abort()
  }
}

export interface StreamDonePayload {
  conversationId: number
  conversationTitle: string
  reply: string
  provider: string
  model: string
  toolCalls: ToolCallRecord[]
  pendingActions: PendingActionSummary[]
  citations?: KnowledgeCitationView[]
  agentTask?: ChatAgentTaskSummary | null
}

export interface StreamCallbacks {
  onConversation?: (data: { conversationId: number; title: string }) => void
  onToken?: (text: string) => void
  onTool?: (tool: ToolCallRecord) => void
  onAgentTask?: (data: StreamAgentTaskEvent) => void
  onAgentStep?: (step: AgentStepExecutionResult) => void
  onDone?: (data: StreamDonePayload) => void
  onError?: (message: string) => void
}

export async function streamChat(
  body: ChatSendRequest,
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
      else if (eventName === 'agent_task') callbacks.onAgentTask?.(parsed)
      else if (eventName === 'agent_step') callbacks.onAgentStep?.(parsed)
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
