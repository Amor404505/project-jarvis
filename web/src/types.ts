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

export interface VoiceStatusResponse {
  voice_enabled: boolean
  default_asr: string
  default_tts: string
  asr_providers: Array<{ name: string; configured: boolean; active_by_default?: boolean }>
  tts_providers: Array<{ name: string; configured: boolean; codec?: string; sample_rate?: number }>
  privacy_policy?: string
}

export interface WsTicketResponse {
  ticket: string
  expiresInSeconds: number
}
export interface PendingAction {
  id: number
  actionKey: string
  familyId?: number
  targetDeviceKey?: string | null
  conversationId: number
  actionType: string
  description: string
  status: 'PENDING' | 'EXECUTING' | 'APPROVED' | 'REJECTED' | 'EXPIRED' | 'FAILED' | string
  createdAt: string
  expiresAt?: string | null
  resolvedAt?: string | null
  approvedByUsername?: string | null
  executionResult?: string | null
}

export interface AuditLog {
  id: number
  action: string
  riskLevel: string
  detail: string
  createdAt: string
}

// ==========================================
// M2.5 统一对话扩展契约
// ==========================================

export type AgentRole = 'PLANNER' | 'RESEARCHER' | 'EXECUTOR' | 'VERIFIER' | 'COORDINATOR'

export type AgentTaskStatus =
  | 'PENDING'
  | 'PLANNING'
  | 'RUNNING'
  | 'WAITING_APPROVAL'
  | 'PAUSED'
  | 'COMPLETED'
  | 'FAILED'
  | 'CANCELLED'

export type AgentStepStatus =
  | 'PENDING'
  | 'READY'
  | 'RUNNING'
  | 'WAITING_APPROVAL'
  | 'COMPLETED'
  | 'FAILED'
  | 'SKIPPED'
  | 'CANCELLED'

export interface PendingActionSummary {
  id: number
  actionKey: string
  actionType: string
  description: string
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | string
}

export interface TokenUsageSummary {
  prompt_tokens: number
  completion_tokens: number
  total_tokens: number
}

export interface AiPendingConfirmationSummary {
  action_id: string
  action_type: string
  description: string
  arguments: Record<string, string | number | boolean | null>
  step_key?: string | null
}

export interface TaskWorkingMemoryEntry {
  memory_key: string
  content: string
  source_step_key?: string | null
}

export interface AgentStepExecutionResult {
  step_key: string
  status: AgentStepStatus | string
  agent_role: AgentRole | string
  assigned_provider: string
  assigned_model: string
  model_policy_key: string
  attempt_count: number
  output_summary: string
  output_payload: Record<string, unknown>
  error_message: string | null
  requires_approval: boolean
  pending_confirmation: AiPendingConfirmationSummary | null
  usage: TokenUsageSummary
  latency_ms: number
}

/** SSE done 事件与 POST /api/chat 响应内嵌的 Agent DAG 执行摘要（SnakeCase，源自 ai-service AgentRunDagResponse） */
export interface ChatAgentTaskSummary {
  task_id: number | null
  status: AgentTaskStatus | string
  final_summary: string
  step_results: AgentStepExecutionResult[]
  citations?: KnowledgeCitationView[]
  pending_confirmations?: AiPendingConfirmationSummary[]
  working_memories?: TaskWorkingMemoryEntry[]
  usage?: TokenUsageSummary
}

export interface StreamAgentTaskEvent {
  task_id?: number | null
  status: AgentTaskStatus | string
  goal?: string
  total_steps?: number
  completed_steps?: number
  final_summary?: string
}

export interface ChatSendRequest {
  conversationId?: number
  message: string
  provider?: string
  model?: string
  providerConfigId?: number
  sceneKey?: string
  kbIds?: number[]
  executionMode?: 'FAST' | 'DAG' | string
}

export interface ChatSendResponse {
  conversationId: number
  conversationTitle: string
  reply: string
  provider: string
  model: string
  toolCalls: ToolCallRecord[]
  pendingActions: PendingActionSummary[]
  citations: KnowledgeCitationView[]
  agentTask: ChatAgentTaskSummary | null
}

// ==========================================
// T-018 / T-019 多模型托管、路由与用量审计
// ==========================================

export interface ModelProviderView {
  id: number
  ownerUserId: number | null
  providerCode: string
  displayName: string
  baseUrl: string
  modelName: string
  hasApiKey: boolean
  apiKeyMask: string | null
  temperature: number
  maxTokens: number | null
  supportsStreaming: boolean
  supportsTools: boolean
  supportsVision: boolean
  supportsJson: boolean
  enabled: boolean
  isDefault: boolean
  priority: number
  lastCheckStatus: string | null
  lastCheckMessage: string | null
  lastCheckedAt: string | null
  createdAt: string
  updatedAt: string
}

export interface ModelProvidersListResponse {
  providers: ModelProviderView[]
  envProviders: ProviderInfo[]
}

export interface ModelProviderCreateRequest {
  providerCode: string
  displayName: string
  baseUrl: string
  modelName: string
  apiKey?: string
  temperature?: number
  maxTokens?: number | null
  supportsStreaming?: boolean
  supportsTools?: boolean
  supportsVision?: boolean
  supportsJson?: boolean
  enabled?: boolean
  isDefault?: boolean
  priority?: number
  systemLevel?: boolean
}

export interface ModelProviderUpdateRequest {
  providerCode?: string
  displayName?: string
  baseUrl?: string
  modelName?: string
  apiKey?: string
  clearApiKey?: boolean
  temperature?: number
  maxTokens?: number | null
  supportsStreaming?: boolean
  supportsTools?: boolean
  supportsVision?: boolean
  supportsJson?: boolean
  enabled?: boolean
  isDefault?: boolean
  priority?: number
}

export interface ModelTestResultView {
  healthy: boolean
  status: string
  message: string
  latencyMs: number | null
  checkedAt: string
  provider: ModelProviderView
}

export interface ModelRoutingPolicyUpdateRequest {
  description?: string
  primaryProviderId?: number | null
  fallbackProviderId?: number | null
  requireTools?: boolean
  maxRetries?: number
  enabled?: boolean
}

export interface ModelRoutingPolicyView {
  sceneKey: string
  description: string | null
  primaryProviderId: number | null
  fallbackProviderId: number | null
  primaryProvider: ModelProviderView | null
  fallbackProvider: ModelProviderView | null
  requireTools: boolean
  maxRetries: number
  enabled: boolean
  updatedByUserId: number | null
  updatedAt: string
}

export interface ModelRoutingOverview {
  policies: ModelRoutingPolicyView[]
  standardScenes: string[]
}

export interface ModelUsageBreakdownView {
  providerCode: string
  modelName: string
  requestCount: number
  successCount: number
  promptTokens: number
  completionTokens: number
  totalTokens: number
}

export interface ModelUsageLogView {
  id: number
  conversationId: number | null
  agentTaskId: number | null
  sceneKey: string | null
  providerCode: string
  modelName: string
  routeReason: string | null
  promptTokens: number
  completionTokens: number
  totalTokens: number
  latencyMs: number
  success: boolean
  errorMessage: string | null
  createdAt: string
}

export interface ModelUsageOverview {
  totalRequests: number
  successRequests: number
  totalPromptTokens: number
  totalCompletionTokens: number
  totalTokens: number
  byModel: ModelUsageBreakdownView[]
  recentLogs: ModelUsageLogView[]
}

// ==========================================
// T-020 知识库管理与混合检索
// ==========================================

export interface KnowledgeBaseCreateRequest {
  name: string
  description?: string
  scopeType?: string
  embeddingProvider?: string
  embeddingModel?: string
}

export interface KnowledgeBaseView {
  id: number
  scopeType: string
  name: string
  description: string | null
  embeddingProvider: string
  embeddingModel: string
  documentCount: number
  totalChunks: number
  createdAt: string
  updatedAt: string
}

export interface KnowledgeDocumentView {
  id: number
  kbId: number
  filename: string
  fileExt: string
  fileSize: number
  sha256: string
  status: string
  chunkCount: number
  errorMessage: string | null
  createdAt: string
  updatedAt: string
}

export interface KnowledgeSearchRequest {
  query: string
  topK?: number
  scoreThreshold?: number
}

export interface KnowledgeCitationView {
  kbId: number | null
  kbName: string | null
  docId: number | null
  filename: string | null
  chunkIndex: number
  score: number
  snippet: string
}

export interface KnowledgeSearchResponse {
  query: string
  citations: KnowledgeCitationView[]
  wrappedContext: string
}

// ==========================================
// T-021 / T-022 Agent DAG 控制面、工具与分层记忆
// ==========================================

export interface AgentTaskCreateRequest {
  goal: string
  conversationId?: number
  turnId?: string
  entryChannel?: 'WEB_CHAT' | 'VOICE_WS' | 'API' | string
  executionMode?: 'FAST' | 'DAG' | string
  maxSteps?: number
  timeoutSeconds?: number
  kbIds?: number[]
  provider?: string
  model?: string
  providerConfigId?: number
  sceneKey?: string
}

export interface AgentTaskStepView {
  id: number
  taskId: number
  stepKey: string
  title: string
  agentRole: AgentRole | string
  priority: number
  dependsOn: string[]
  conflictKey: string | null
  modelPolicyKey: string | null
  assignedProviderCode: string | null
  assignedModelName: string | null
  requiresApproval: boolean
  pendingActionId: number | null
  status: AgentStepStatus | string
  attemptCount: number
  maxAttempts: number
  timeoutSeconds: number
  inputJson: string | null
  outputJson: string | null
  errorMessage: string | null
  createdAt: string
  updatedAt: string
}

/** GET /api/agent/tasks/{id} 返回的完整持久化工单详情（CamelCase，源自 Java AgentTaskView） */
export interface AgentTaskView {
  id: number
  userId: number
  conversationId: number | null
  turnId: string | null
  entryChannel: 'WEB_CHAT' | 'VOICE_WS' | 'API' | string
  goal: string
  intentType: string | null
  executionMode: 'FAST' | 'DAG' | string
  status: AgentTaskStatus | string
  maxSteps: number
  timeoutSeconds: number
  planJson: string | null
  finalSummary: string | null
  errorMessage: string | null
  createdAt: string
  updatedAt: string
  completedAt: string | null
  steps: AgentTaskStepView[]
}

export interface AgentToolConfigView {
  id: number
  toolName: string
  displayName: string
  description: string
  riskLevel: string
  enabled: boolean
  timeoutSeconds: number
  updatedByUserId: number | null
  createdAt: string
  updatedAt: string
}

export interface AgentToolUpdateRequest {
  displayName?: string
  description?: string
  riskLevel?: string
  enabled?: boolean
  timeoutSeconds?: number
}

export interface LayeredMemoryUpsertRequest {
  memoryLayer: string
  scopeRef?: string
  memoryKey?: string
  content: string
  sourceType?: string
  sourceRef?: string
  confidence?: number
  expiresAt?: string
}

export interface LayeredMemoryView {
  id: number
  userId: number
  memoryLayer: string
  scopeRef: string | null
  memoryKey: string | null
  content: string
  sourceType: string | null
  sourceRef: string | null
  confidence: number
  expiresAt: string | null
  active: boolean
  createdAt: string
  updatedAt: string
}


// ==========================================
// M07 智能家居与 M08 3D 数字孪生契约
// ==========================================

export type SmartHomeDeviceType =
  | 'LIGHT'
  | 'AC'
  | 'CURTAIN'
  | 'FAN'
  | 'TV'
  | 'WASHER'
  | 'PC_STATION'
  | 'SWITCH'
  | 'PLUG'
  | 'SENSOR'
  | 'CAMERA'
  | 'POWER_METER'
  | 'DOOR_LOCK'

export interface SmartHomeRoomView {
  id: number
  code: string
  name: string
  roomType: string
  floorLevel: number
  areaSqm: number
  sortOrder: number
  layout: Record<string, unknown>
}

export interface SmartHomeDeviceView {
  id: number
  deviceKey: string
  name: string
  deviceType: SmartHomeDeviceType | string
  roomCode: string
  adapterType: 'VIRTUAL' | 'HOME_ASSISTANT' | string
  isVirtual: boolean
  haEntityId: string | null
  online: boolean
  powerWatts: number
  sensitiveControl: boolean
  enabled: boolean
  state: Record<string, unknown>
  capabilities: Record<string, unknown>
  position3d: Record<string, unknown>
  updatedAt: string
}

export interface DeviceControlResult {
  executed: boolean
  requiresApproval: boolean
  pendingActionId: number | null
  message: string
  device: SmartHomeDeviceView
}

export interface SceneActionSpec {
  deviceKey: string
  command: Record<string, unknown>
  delaySeconds?: number | null
}

export interface ScheduledActionView {
  id: number
  targetType: 'DEVICE' | 'SCENE' | string
  deviceKey: string | null
  sceneKey: string | null
  targetName: string
  command: Record<string, unknown>
  delaySeconds: number
  executeAt: string
  status: 'PENDING' | 'EXECUTED' | 'CANCELLED' | 'FAILED' | string
  reason?: string | null
  resultMessage?: string | null
  source: string
  username: string
  createdAt: string
  executedAt?: string | null
}

export interface HaDiscoveredEntityView {
  entityId: string
  domain: string
  friendlyName: string
  state: string
  alreadyBound: boolean
  boundDeviceKey?: string | null
}

export interface SmartHomeSceneView {
  id: number
  sceneKey: string
  name: string
  description: string
  icon: string
  actions: SceneActionSpec[]
  enabled: boolean
  systemPreset: boolean
  updatedAt: string
}

export interface SceneActivationResult {
  sceneKey: string
  sceneName: string
  totalActions: number
  executedCount: number
  pendingApprovalCount: number
  notices: string[]
  updatedDevices: SmartHomeDeviceView[]
}

export interface RoomEnergyBreakdown {
  roomCode: string
  roomName: string
  powerWatts: number
  activeDevices: number
}

export interface DeviceEnergyBreakdown {
  deviceKey: string
  name: string
  roomCode: string
  deviceType: string
  powerWatts: number
  isVirtual: boolean
}

export interface EnergyAnomalyAlert {
  deviceKey: string
  deviceName: string
  powerWatts: number
  level: string
  reason: string
}

export interface SmartHomeStateLogView {
  id: number
  deviceKey: string
  username: string | null
  source: string
  command: string
  powerWatts: number
  createdAt: string
}

export interface EnergyOverviewView {
  totalPowerWatts: number
  estimatedDailyKwh: number
  estimatedMonthlyCostRmb: number
  onlineDeviceCount: number
  virtualDeviceCount: number
  haDeviceCount: number
  byRoom: RoomEnergyBreakdown[]
  topDevices: DeviceEnergyBreakdown[]
  anomalies: EnergyAnomalyAlert[]
  recentLogs: SmartHomeStateLogView[]
}

export interface CameraDeviceView {
  deviceKey: string
  name: string
  roomCode: string
  online: boolean
  isVirtual: boolean
  streamStatus: string
  privacyEnabled: boolean
  integrationHint: string
  rtspNote: string
}

export interface HaConfigView {
  baseUrl: string
  hasToken: boolean
  tokenMask: string | null
  enabled: boolean
  verifySsl: boolean
  syncIntervalSec: number
  lastSyncStatus: string
  lastSyncMessage: string | null
  lastSyncedAt: string | null
  updatedAt: string | null
}

export interface HaConfigUpdateRequest {
  baseUrl?: string
  accessToken?: string
  clearToken?: boolean
  enabled?: boolean
  verifySsl?: boolean
  syncIntervalSec?: number
}

export interface HaProbeResult {
  ok: boolean
  status: string
  message: string
  syncedCount: number
}

export interface HomeFloorPlanView {
  id: number
  planKey: string
  name: string
  description: string
  sourceType: 'SAMPLE_TEMPLATE' | 'UPLOADED_IMAGE' | 'CUSTOM_JSON' | string
  imageRef: string | null
  isSample: boolean
  isActive: boolean
  versionNo: number
  widthMeters: number
  depthMeters: number
  stylePreset: string
  layout: Record<string, unknown>
  createdAt: string
  updatedAt: string
}

export interface HomeFloorPlanVersionSummaryView {
  id: number
  floorPlanId: number
  planKey: string
  versionNo: number
  name: string
  changeSummary: string
  sourceType: string
  widthMeters: number
  depthMeters: number
  stylePreset: string
  createdByUserId: number | null
  createdAt: string
}

export interface HomeFloorPlanVersionDetailView extends HomeFloorPlanVersionSummaryView {
  layout: Record<string, unknown>
}

export interface FloorPlanUploadResult {
  filename: string
  imageUrl: string
  sizeBytes: number
  note: string
}

export interface SmartHomeOverviewView {
  rooms: SmartHomeRoomView[]
  devices: SmartHomeDeviceView[]
  scenes: SmartHomeSceneView[]
  energy: EnergyOverviewView
  activeFloorPlan: HomeFloorPlanView | null
  haConfig: HaConfigView
}

export interface FamilyEventView {
  id: number
  title: string
  category: string
  eventTime: string
  remindAt?: string | null
  repeatRule: string
  status: string
  reminded: boolean
  notes?: string | null
}

export interface FamilyNotificationView {
  id: number
  title: string
  content: string
  channel: string
  level: string
  readFlag: boolean
  createdAt: string
}

export interface EduProfileView {
  id: number
  childName: string
  ageYears: number
  gradeLevel: string
  semester?: 'UPPER' | 'LOWER' | string
  dailyLimitMinutes: number
  usedTodayMinutes: number
  safeModeEnforced: boolean
  petStars?: number
}

export interface EduKnowledgeCardView {
  cardKey: string
  subject: string
  subjectLabel: string
  gradeLevel: string
  semester: string
  semesterLabel: string
  title: string
  summary: string
  keyPoints: string[]
  funTryTitle: string
  funTrySteps: string[]
  quizQuestion: string
  quizOptions: string[]
  quizHint: string
  expectedAnswer: string
  starReward: number
}

export interface EduChatMessageView {
  id: number
  profileId: number
  role: 'user' | 'assistant' | string
  content: string
  provider?: string | null
  model?: string | null
  createdAt: string
}

export interface EduQaResponse {
  userMessage: EduChatMessageView
  assistantMessage: EduChatMessageView
  petReaction: string
  usedTodayMinutes: number
  dailyLimitMinutes: number
}

export interface EduExerciseView {
  id: number
  profileId: number
  subject: string
  gradeLevel: string
  question: string
  referenceHint: string
  studentAnswer?: string | null
  isCorrect?: boolean | null
  feedback?: string | null
  status: string
}

export interface EduMistakeView {
  id: number
  profileId: number
  exerciseId: number
  subject: string
  question: string
  studentAnswer: string
  guidanceNote: string
  mastered: boolean
}

export interface CameraVisionPolicyView {
  deviceKey: string
  protocol: string
  streamEndpoint?: string | null
  authorized: boolean
  privacyMode: boolean
  retentionDays: number
  enabled: boolean
}

export interface ModelBudgetStatusView {
  dailyTokenLimit: number
  monthlyTokenLimit: number
  dailyTokensUsed: number
  monthlyTokensUsed: number
  exceedAction: string
  enabled: boolean
  exceeded: boolean
  statusMessage: string
}

export interface FamilyMemberView {
  userId: number
  username: string
  displayName: string
  role: string
  joinedAt: string
}

export interface FamilyOverviewView {
  familyId: number
  familyName: string
  deploymentTier: string
  ownerUserId?: number | null
  members: FamilyMemberView[]
}

export interface FamilyInviteView {
  id: number
  familyId: number
  inviteCode: string
  targetRole: string
  used: boolean
  expiresAt: string
}

export interface CreateFamilyResult {
  family: FamilyOverviewView
  auth: AuthResponse
}

export interface PluginView {
  id: number
  familyId: number
  pluginKey: string
  displayName: string
  category: string
  version: string
  description: string
  enabled: boolean
  builtin: boolean
  permissions: string[]
  tools: string[]
  config: Record<string, unknown>
  updatedAt: string
}

export interface RegisterPluginRequest {
  pluginKey: string
  displayName: string
  category?: string
  version?: string
  description?: string
  permissions?: string[]
  tools?: string[]
  config?: Record<string, unknown>
}
