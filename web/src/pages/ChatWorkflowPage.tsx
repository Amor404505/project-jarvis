import { FormEvent, type MutableRefObject, useEffect, useRef, useState } from 'react'
import {
  BookOpen,
  CheckCircle2,
  Circle,
  GitBranch,
  MessageSquarePlus,
  PanelRightClose,
  PanelRightOpen,
  RotateCcw,
  Send,
  ShieldAlert,
  Trash2,
  Volume2,
} from 'lucide-react'
import { api, streamChat } from '../api'
import { AgentDagTaskCard, InlineDagSummaryCard } from '../components/AgentDagPanel'
import { CitationList } from '../components/CitationList'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { VoiceControlBar } from '../components/VoiceControlBar'
import { emitJarvisUiState } from '../voice/voiceEngine'
import type {
  AgentStepExecutionResult,
  AgentTaskView,
  AuditLog,
  ChatAgentTaskSummary,
  ChatMessage,
  Conversation,
  KnowledgeBaseView,
  KnowledgeCitationView,
  LayeredMemoryView,
  MemoryItem,
  ModelProviderView,
  PendingAction,
  ProviderInfo,
  TodoItem,
  ToolCallRecord,
  UserInfo,
} from '../types'

export type UiChatMessage = ChatMessage & {
  isError?: boolean
  retryText?: string
  citations?: KnowledgeCitationView[]
  agentTask?: ChatAgentTaskSummary | null
}

export type TurnExtraData = {
  convId: number
  citations?: KnowledgeCitationView[]
  agentTask?: ChatAgentTaskSummary | null
}

const STARTER_PROMPTS = [
  '现在几点了？',
  '帮我记一个待办：整理家庭智能设备清单',
  '记住我喜欢书房保持柔和暖光',
  '帮我开门',
]

const SCENE_OPTIONS = [
  { value: '', label: '自动场景' },
  { value: 'chat_default', label: '常规对话 (chat_default)' },
  { value: 'complex_reasoning', label: '深度推理 (complex_reasoning)' },
  { value: 'coding', label: '编程辅助 (coding)' },
  { value: 'planning', label: '任务规划 (planning)' },
]

const LAYERED_MEMORY_LAYERS = [
  'ALL',
  'USER_FACT',
  'CONVERSATION_SUMMARY',
  'TASK_WORKING',
  'TASK_ARCHIVE',
]

interface ChatWorkflowPageProps {
  user: UserInfo
  managedProviders: ModelProviderView[]
  envProviders: ProviderInfo[]
  knowledgeBases: KnowledgeBaseView[]
  conversations: Conversation[]
  todos: TodoItem[]
  memories: MemoryItem[]
  layeredMemories: LayeredMemoryView[]
  agentTasks: AgentTaskView[]
  pendingActions: PendingAction[]
  auditLogs: AuditLog[]
  activeConvId: number | null
  activeTask: AgentTaskView | null
  selectedKbIds: number[]
  selectedModelTarget: string
  sceneKey: string
  executionMode: '' | 'FAST' | 'DAG'
  turnExtrasRef: MutableRefObject<Record<number, TurnExtraData>>
  onActiveConvIdChange: (convId: number | null) => void
  onActiveTaskChange: (task: AgentTaskView | null) => void
  onSelectedKbIdsChange: (updater: number[] | ((prev: number[]) => number[])) => void
  onSelectedModelTargetChange: (target: string) => void
  onSceneKeyChange: (scene: string) => void
  onExecutionModeChange: (mode: '' | 'FAST' | 'DAG') => void
  onRefreshWorkspace: () => Promise<void>
  onConversationsChange: (convs: Conversation[]) => void
  onTodosChange: (todos: TodoItem[]) => void
  onMemoriesChange: (memories: MemoryItem[]) => void
  onLayeredMemoriesChange: (items: LayeredMemoryView[]) => void
}

export function ChatWorkflowPage({
  user,
  managedProviders,
  envProviders,
  knowledgeBases,
  conversations,
  todos,
  memories,
  layeredMemories,
  agentTasks,
  pendingActions,
  auditLogs,
  activeConvId,
  activeTask,
  selectedKbIds,
  selectedModelTarget,
  sceneKey,
  executionMode,
  turnExtrasRef,
  onActiveConvIdChange: setActiveConvId,
  onActiveTaskChange: setActiveTask,
  onSelectedKbIdsChange: setSelectedKbIds,
  onSelectedModelTargetChange: setSelectedModelTarget,
  onSceneKeyChange: setSceneKey,
  onExecutionModeChange: setExecutionMode,
  onRefreshWorkspace,
  onConversationsChange,
  onTodosChange,
  onMemoriesChange,
  onLayeredMemoriesChange,
}: ChatWorkflowPageProps) {
  const [messages, setMessages] = useState<UiChatMessage[]>([])
  const [input, setInput] = useState('')
  const [streaming, setStreaming] = useState(false)
  const [streamTools, setStreamTools] = useState<ToolCallRecord[]>([])
  const [liveDagStatus, setLiveDagStatus] = useState<string | null>(null)
  const [liveDagSteps, setLiveDagSteps] = useState<AgentStepExecutionResult[]>([])

  const [taskBusyAction, setTaskBusyAction] = useState<string | null>(null)
  const [taskError, setTaskError] = useState<string | null>(null)

  const [rightTab, setRightTab] = useState<'todos' | 'memories' | 'tasks' | 'audit'>('todos')
  const [inspectorOpen, setInspectorOpen] = useState(false)
  const [memorySubTab, setMemorySubTab] = useState<'basic' | 'layered'>('basic')
  const [layeredFilter, setLayeredFilter] = useState<string>('ALL')
  const [newTodo, setNewTodo] = useState('')
  const [newMemory, setNewMemory] = useState('')
  const [newLayeredKey, setNewLayeredKey] = useState('')
  const [newLayeredContent, setNewLayeredContent] = useState('')
  const [layeredError, setLayeredError] = useState<string | null>(null)

  const [confirmDeleteConv, setConfirmDeleteConv] = useState<Conversation | null>(null)
  const [confirmDeleteTodo, setConfirmDeleteTodo] = useState<TodoItem | null>(null)
  const [confirmDeleteMemory, setConfirmDeleteMemory] = useState<MemoryItem | null>(null)
  const [confirmDeleteLayered, setConfirmDeleteLayered] = useState<LayeredMemoryView | null>(null)
  const [confirmBusy, setConfirmBusy] = useState(false)

  const bottomRef = useRef<HTMLDivElement>(null)
  const voiceSpeakRef = useRef<((text: string) => void) | null>(null)
  const wsAssistantTempIdRef = useRef<number | null>(null)

  useEffect(() => {
    if (activeConvId === null) {
      setMessages([])
      return
    }
    let cancelled = false
    api
      .messages(activeConvId)
      .then((persisted) => {
        if (!cancelled) {
          setMessages(mergePersistedMessages(persisted))
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
    // 仅在组件重新挂载或切换到其他会话 ID 时恢复，避免与流式对话实时 state 冲突
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, streaming, liveDagSteps])

  function mergePersistedMessages(persisted: ChatMessage[]): UiChatMessage[] {
    return persisted.map((item) => {
      const extras = turnExtrasRef.current[item.id]
      if (!extras || extras.convId !== item.conversationId) return item
      return {
        ...item,
        citations: extras.citations,
        agentTask: extras.agentTask ?? null,
      }
    })
  }

  function resolveModelSelection(): { provider?: string; providerConfigId?: number } {
    if (selectedModelTarget.startsWith('managed:')) {
      return { providerConfigId: Number(selectedModelTarget.slice('managed:'.length)) }
    }
    if (selectedModelTarget.startsWith('env:')) {
      return { provider: selectedModelTarget.slice('env:'.length) }
    }
    return {}
  }

  function toggleKbId(kbId: number) {
    setSelectedKbIds((prev) =>
      prev.includes(kbId) ? prev.filter((id) => id !== kbId) : [...prev, kbId],
    )
  }

  async function selectConversation(convId: number) {
    setActiveConvId(convId)
    const list = await api.messages(convId)
    setMessages(mergePersistedMessages(list))
  }

  function handleRetry(errorMsgId: number, retryText: string) {
    if (streaming) return
    setMessages((prev) => {
      const idx = prev.findIndex((m) => m.id === errorMsgId)
      if (idx === -1) return prev
      const removeIds = new Set<number>([errorMsgId])
      if (idx > 0 && prev[idx - 1].role === 'user') {
        removeIds.add(prev[idx - 1].id)
      }
      return prev.filter((m) => !removeIds.has(m.id))
    })
    void sendMessage(retryText)
  }

  async function sendMessage(overrideText?: string): Promise<string | null> {
    const text = (overrideText ?? input).trim()
    if (!text || streaming) return null

    if (overrideText === undefined) {
      setInput('')
    }
    setStreaming(true)
    emitJarvisUiState('thinking', '正在生成回复')
    setStreamTools([])
    setLiveDagStatus(null)
    setLiveDagSteps([])
    setTaskError(null)

    const prevMessageIds = new Set(messages.map((m) => m.id))
    const tempUserId = Date.now()
    const tempAssistantId = tempUserId + 1
    const nowIso = new Date().toISOString()

    setMessages((prev) => [
      ...prev,
      {
        id: tempUserId,
        conversationId: activeConvId ?? 0,
        role: 'user',
        content: text,
        createdAt: nowIso,
      },
      {
        id: tempAssistantId,
        conversationId: activeConvId ?? 0,
        role: 'assistant',
        content: '',
        createdAt: nowIso,
      },
    ])

    let resolvedConvId = activeConvId
    let hasDone = false
    let hasError = false
    let finalReplyText: string | null = null
    let latestCitations: KnowledgeCitationView[] | undefined
    let latestAgentTask: ChatAgentTaskSummary | null | undefined

    const { provider, providerConfigId } = resolveModelSelection()

    try {
      await streamChat(
        {
          conversationId: activeConvId ?? undefined,
          message: text,
          provider,
          providerConfigId,
          sceneKey: sceneKey || undefined,
          kbIds: selectedKbIds.length > 0 ? selectedKbIds : undefined,
          executionMode: executionMode || undefined,
        },
        {
          onConversation: (c) => {
            resolvedConvId = c.conversationId
            setActiveConvId(c.conversationId)
          },
          onTool: (tool) => {
            setStreamTools((prev) => [...prev, tool])
          },
          onAgentTask: (ev) => {
            setLiveDagStatus(ev.status)
          },
          onAgentStep: (step) => {
            setLiveDagSteps((prev) => {
              const idx = prev.findIndex((s) => s.step_key === step.step_key)
              if (idx >= 0) {
                const next = [...prev]
                next[idx] = step
                return next
              }
              return [...prev, step]
            })
          },
          onToken: (chunk) => {
            setMessages((prev) =>
              prev.map((m) => (m.id === tempAssistantId ? { ...m, content: m.content + chunk } : m)),
            )
          },
          onDone: async (done) => {
            hasDone = true
            finalReplyText = done.reply
            latestCitations = done.citations
            latestAgentTask = done.agentTask
            setMessages((prev) =>
              prev.map((m) =>
                m.id === tempAssistantId
                  ? {
                      ...m,
                      conversationId: done.conversationId,
                      content: done.reply,
                      provider: done.provider,
                      model: done.model,
                      toolCallsJson: done.toolCalls?.length ? JSON.stringify(done.toolCalls) : undefined,
                      citations: done.citations,
                      agentTask: done.agentTask ?? null,
                    }
                  : m,
              ),
            )
            setStreamTools([])
            setLiveDagStatus(null)
            setLiveDagSteps([])
            await onRefreshWorkspace().catch(() => {})
            if (done.conversationId) {
              setActiveConvId(done.conversationId)
            }
            if (done.agentTask?.task_id) {
              api
                .agentTask(done.agentTask.task_id)
                .then(setActiveTask)
                .catch(() => {})
            }
          },
          onError: (msg) => {
            hasError = true
            setStreamTools([])
            setLiveDagStatus(null)
            setLiveDagSteps([])
            setMessages((prev) =>
              prev.map((m) =>
                m.id === tempAssistantId
                  ? { ...m, content: `错误：${msg}`, isError: true, retryText: text }
                  : m,
              ),
            )
          },
        },
      )
    } catch (err) {
      hasError = true
      setStreamTools([])
      setLiveDagStatus(null)
      setLiveDagSteps([])
      const msg = err instanceof Error ? err.message : '请求失败'
      setMessages((prev) =>
        prev.map((m) =>
          m.id === tempAssistantId
            ? { ...m, content: `错误：${msg}`, isError: true, retryText: text }
            : m,
        ),
      )
      emitJarvisUiState('task_failed', msg)
    } finally {
      setStreaming(false)
      if (!hasError && hasDone) {
        emitJarvisUiState('task_success', '回复完成')
      }
      if (!hasError && hasDone && resolvedConvId) {
        api
          .messages(resolvedConvId)
          .then((persisted) => {
            const newAssistant = [...persisted]
              .reverse()
              .find(
                (m) =>
                  m.role === 'assistant' &&
                  m.provider !== 'system' &&
                  !prevMessageIds.has(m.id),
              )
            if (newAssistant && (latestCitations?.length || latestAgentTask)) {
              turnExtrasRef.current[newAssistant.id] = {
                convId: newAssistant.conversationId,
                citations: latestCitations,
                agentTask: latestAgentTask ?? null,
              }
            }
            setMessages(mergePersistedMessages(persisted))
          })
          .catch(() => {})
      } else if (hasError && resolvedConvId) {
        api.conversations().then(onConversationsChange).catch(() => {})
      }
    }
    return finalReplyText
  }

  async function handleCreateDagTask() {
    const goal = input.trim()
    if (!goal || streaming || taskBusyAction) return
    setTaskBusyAction('create')
    setTaskError(null)
    const { provider, providerConfigId } = resolveModelSelection()
    try {
      const created = await api.createAgentTask({
        goal,
        conversationId: activeConvId ?? undefined,
        entryChannel: 'WEB_CHAT',
        executionMode: 'DAG',
        kbIds: selectedKbIds.length > 0 ? selectedKbIds : undefined,
        provider,
        providerConfigId,
        sceneKey: sceneKey || undefined,
      })
      setInput('')
      setActiveTask(created)
      setRightTab('tasks')
      await onRefreshWorkspace()
    } catch (err) {
      setTaskError(err instanceof Error ? err.message : '创建 DAG 工单失败')
    } finally {
      setTaskBusyAction(null)
    }
  }

  async function handleOpenTask(taskId: number) {
    setTaskBusyAction('load')
    setTaskError(null)
    try {
      const detail = await api.agentTask(taskId)
      setActiveTask(detail)
    } catch (err) {
      setTaskError(err instanceof Error ? err.message : '加载任务详情失败')
    } finally {
      setTaskBusyAction(null)
    }
  }

  async function runTaskControl(actionKey: string, actionFn: () => Promise<AgentTaskView>) {
    setTaskBusyAction(actionKey)
    setTaskError(null)
    try {
      const updated = await actionFn()
      setActiveTask(updated)
      await onRefreshWorkspace()
      if (activeConvId) {
        const persisted = await api.messages(activeConvId)
        setMessages(mergePersistedMessages(persisted))
      }
    } catch (err) {
      setTaskError(err instanceof Error ? err.message : '工作流操作失败')
    } finally {
      setTaskBusyAction(null)
    }
  }

  async function handleResolveAction(actionId: number, approve: boolean) {
    setTaskError(null)
    try {
      await api.resolveAction(actionId, approve)
      await onRefreshWorkspace()
      if (activeTask) {
        const refreshedTask = await api.agentTask(activeTask.id).catch(() => null)
        if (refreshedTask) {
          setActiveTask(refreshedTask)
        }
      }
      if (activeConvId) {
        const persisted = await api.messages(activeConvId)
        setMessages(mergePersistedMessages(persisted))
      }
    } catch (err) {
      setTaskError(err instanceof Error ? err.message : '审批操作失败')
    }
  }

  async function handleAddTodo(e: FormEvent) {
    e.preventDefault()
    if (!newTodo.trim()) return
    await api.createTodo(newTodo.trim())
    setNewTodo('')
    await onRefreshWorkspace()
  }

  async function handleAddMemory(e: FormEvent) {
    e.preventDefault()
    if (!newMemory.trim()) return
    await api.createMemory(newMemory.trim())
    setNewMemory('')
    await onRefreshWorkspace()
  }

  async function handleAddLayeredMemory(e: FormEvent) {
    e.preventDefault()
    if (!newLayeredContent.trim()) return
    setLayeredError(null)
    try {
      await api.upsertLayeredMemory({
        memoryLayer: 'USER_FACT',
        memoryKey: newLayeredKey.trim() || undefined,
        content: newLayeredContent.trim(),
        sourceType: 'USER',
      })
      setNewLayeredKey('')
      setNewLayeredContent('')
      onLayeredMemoriesChange(await api.layeredMemories())
    } catch (err) {
      setLayeredError(err instanceof Error ? err.message : '写入分层记忆失败')
    }
  }

  async function confirmDeleteConversation() {
    if (!confirmDeleteConv) return
    setConfirmBusy(true)
    try {
      await api.deleteConversation(confirmDeleteConv.id)
      if (activeConvId === confirmDeleteConv.id) {
        setActiveConvId(null)
        setMessages([])
      }
      onConversationsChange(await api.conversations())
      setConfirmDeleteConv(null)
    } finally {
      setConfirmBusy(false)
    }
  }

  async function confirmDeleteTodoItem() {
    if (!confirmDeleteTodo) return
    setConfirmBusy(true)
    try {
      await api.deleteTodo(confirmDeleteTodo.id)
      onTodosChange(await api.todos())
      setConfirmDeleteTodo(null)
    } finally {
      setConfirmBusy(false)
    }
  }

  async function confirmDeleteBasicMemory() {
    if (!confirmDeleteMemory) return
    setConfirmBusy(true)
    try {
      await api.deleteMemory(confirmDeleteMemory.id)
      onMemoriesChange(await api.memories())
      setConfirmDeleteMemory(null)
    } finally {
      setConfirmBusy(false)
    }
  }

  async function confirmDeleteLayeredMemory() {
    if (!confirmDeleteLayered) return
    setConfirmBusy(true)
    try {
      await api.deleteLayeredMemory(confirmDeleteLayered.id)
      onLayeredMemoriesChange(await api.layeredMemories())
      setConfirmDeleteLayered(null)
    } finally {
      setConfirmBusy(false)
    }
  }

  const defaultManaged = managedProviders.find((p) => p.isDefault && p.enabled)
  const defaultEnv = envProviders.find((p) => p.active_by_default)
  const filteredLayeredMemories =
    layeredFilter === 'ALL'
      ? layeredMemories
      : layeredMemories.filter((m) => m.memoryLayer === layeredFilter)

  return (
    <div className={`layout ${inspectorOpen ? '' : 'inspector-collapsed'}`}>
      <aside className="sidebar">
        <div className="sidebar-head">
          <button
            className="new-chat-btn"
            onClick={() => {
              setActiveConvId(null)
              setMessages([])
            }}
          >
            <MessageSquarePlus size={16} />
            <span>新建对话</span>
          </button>
        </div>

        <div className="conv-list">
          {conversations.map((conv) => (
            <div
              key={conv.id}
              className={`conv-item ${activeConvId === conv.id ? 'active' : ''}`}
              onClick={() => void selectConversation(conv.id)}
            >
              <span className="conv-title">{conv.title}</span>
              <button
                className="icon-btn"
                title="删除会话"
                onClick={(e) => {
                  e.stopPropagation()
                  setConfirmDeleteConv(conv)
                }}
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
      </aside>

      <main className="chat-main">
        <header className="chat-topbar chat-topbar-extended">
          <div className="chat-topbar-row">
            <div>
              <strong>对话与工作流中枢</strong>
              {defaultManaged ? (
                <span className="badge" style={{ marginLeft: 10 }}>
                  默认托管：{defaultManaged.displayName} ({defaultManaged.modelName})
                </span>
              ) : (
                defaultEnv && (
                  <span className="badge" style={{ marginLeft: 10 }}>
                    默认路由：{defaultEnv.name} ({defaultEnv.model})
                  </span>
                )
              )}
            </div>

            <div className="chat-controls-group">
              <select
                aria-label="选择对话模型"
                className="provider-select"
                value={selectedModelTarget}
                onChange={(e) => setSelectedModelTarget(e.target.value)}
              >
                <option value="auto">自动路由（推荐）</option>
                {managedProviders.length > 0 && (
                  <optgroup label="托管模型配置">
                    {managedProviders.map((p) => (
                      <option key={`m-${p.id}`} value={`managed:${p.id}`} disabled={!p.enabled}>
                        {p.displayName} · {p.modelName} {!p.enabled ? '(已停用)' : ''}
                      </option>
                    ))}
                  </optgroup>
                )}
                {envProviders.length > 0 && (
                  <optgroup label="环境变量通道">
                    {envProviders.map((p) => (
                      <option key={`e-${p.name}`} value={`env:${p.name}`} disabled={!p.configured}>
                        {p.name} · {p.model} {!p.configured ? '(未配置 Key)' : ''}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>

              <select
                aria-label="选择路由场景"
                className="provider-select"
                value={sceneKey}
                onChange={(e) => setSceneKey(e.target.value)}
              >
                {SCENE_OPTIONS.map((opt) => (
                  <option key={opt.value || 'auto-scene'} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>

              <select
                aria-label="选择执行模式"
                className="provider-select"
                value={executionMode}
                onChange={(e) => setExecutionMode(e.target.value as '' | 'FAST' | 'DAG')}
              >
                <option value="">模式：自动分流</option>
                <option value="FAST">FAST（低延迟直答）</option>
                <option value="DAG">COMPLEX_DAG（多 Agent 协同）</option>
              </select>

              <button
                type="button"
                className={`icon-btn ${inspectorOpen ? 'active' : ''}`}
                title={inspectorOpen ? '收起右侧信息栏' : '展开待办 / 记忆 / 任务 / 审计'}
                aria-label={inspectorOpen ? '收起右侧信息栏' : '展开右侧信息栏'}
                onClick={() => setInspectorOpen((v) => !v)}
              >
                {inspectorOpen ? <PanelRightClose size={16} /> : <PanelRightOpen size={16} />}
              </button>
            </div>
          </div>

          <div className="kb-mount-bar">
            <span className="kb-mount-label">
              <BookOpen size={13} />
              <span>挂载知识库：</span>
            </span>
            {knowledgeBases.length === 0 ? (
              <span className="kb-mount-empty">暂无可用知识库（可在“知识库”页创建）</span>
            ) : (
              <>
                {knowledgeBases.map((kb) => {
                  const active = selectedKbIds.includes(kb.id)
                  return (
                    <button
                      key={kb.id}
                      type="button"
                      className={`kb-chip ${active ? 'active' : ''}`}
                      onClick={() => toggleKbId(kb.id)}
                    >
                      <span>{kb.name}</span>
                      <span className="kb-chip-count">{kb.documentCount}</span>
                    </button>
                  )
                })}
                {selectedKbIds.length > 0 && (
                  <button
                    type="button"
                    className="kb-clear-btn"
                    onClick={() => setSelectedKbIds([])}
                  >
                    清空 ({selectedKbIds.length})
                  </button>
                )}
              </>
            )}
          </div>
        </header>

        {taskError && (
          <div className="error-banner" style={{ margin: '10px 20px 0' }}>
            {taskError}
          </div>
        )}

        {activeTask && (
          <AgentDagTaskCard
            task={activeTask}
            pendingActions={pendingActions}
            busyAction={taskBusyAction}
            onExecute={(id) =>
              runTaskControl('execute', () =>
                api.executeAgentTask(id, selectedKbIds.length > 0 ? selectedKbIds : undefined),
              )
            }
            onPause={(id) => runTaskControl('pause', () => api.pauseAgentTask(id))}
            onResume={(id) => runTaskControl('resume', () => api.resumeAgentTask(id))}
            onCancel={(id) => runTaskControl('cancel', () => api.cancelAgentTask(id))}
            onRetryStep={(taskId, stepKey) =>
              runTaskControl(`retry:${stepKey}`, () => api.retryAgentStep(taskId, stepKey))
            }
            onRefresh={(id) => runTaskControl('refresh', () => api.agentTask(id))}
            onResolveAction={handleResolveAction}
            onClose={() => setActiveTask(null)}
          />
        )}

        <div className="chat-messages">
          {messages.length === 0 ? (
            <div className="empty-state">
              <h3>你好，{user.displayName}，欢迎回家</h3>
              <p>
                我是你的私人家庭管家 JARVIS。无论是调节灯光空调、查询家里状态、记录日程待办，还是帮你整理资料与规划任务，直接告诉我就可以。
              </p>
              <div className="prompt-chips">
                {STARTER_PROMPTS.map((p) => (
                  <button key={p} className="chip" onClick={() => void sendMessage(p)}>
                    {p}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m) => {
              let tools: ToolCallRecord[] = []
              if (m.toolCallsJson) {
                try {
                  tools = JSON.parse(m.toolCallsJson)
                } catch {
                  tools = []
                }
              }
              return (
                <div key={m.id} className={`msg-row ${m.role}`}>
                  {tools.map((t, idx) => (
                    <div
                      key={idx}
                      className={`tool-pill ${t.risk_level === 'SENSITIVE' ? 'sensitive' : ''}`}
                    >
                      工具 `{t.tool_name}` · {t.status} — {t.result_summary}
                    </div>
                  ))}
                  {m.agentTask && <InlineDagSummaryCard summary={m.agentTask} />}
                  <div className={`bubble ${m.isError ? 'error' : ''}`}>
                    <div>{m.content || (streaming ? '思考中...' : '')}</div>
                    {m.isError && m.retryText && !streaming && (
                      <div className="error-actions">
                        <span className="error-hint">请求未完成，可点击重试或继续输入</span>
                        <button
                          type="button"
                          className="retry-btn"
                          onClick={() => handleRetry(m.id, m.retryText!)}
                        >
                          <RotateCcw size={13} />
                          <span>重试</span>
                        </button>
                      </div>
                    )}
                  </div>
                  {m.citations && m.citations.length > 0 && (
                    <CitationList citations={m.citations} />
                  )}
                  {m.provider && (
                    <div className="msg-meta" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span>
                        {m.provider} / {m.model}
                      </span>
                      {m.role === 'assistant' && m.content && !m.isError && (
                        <button
                          type="button"
                          className="btn-xs"
                          onClick={() => voiceSpeakRef.current?.(m.content)}
                          title="语音朗读此条回复"
                        >
                          <Volume2 size={11} /> 朗读
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )
            })
          )}
          {streaming && (liveDagStatus || liveDagSteps.length > 0) && (
            <div className="msg-row assistant">
              <InlineDagSummaryCard liveStatus={liveDagStatus} liveSteps={liveDagSteps} />
            </div>
          )}
          {streaming && streamTools.length > 0 && (
            <div className="msg-row assistant">
              {streamTools.map((t, i) => (
                <div key={i} className={`tool-pill ${t.risk_level === 'SENSITIVE' ? 'sensitive' : ''}`}>
                  执行中 `{t.tool_name}` — {t.result_summary}
                </div>
              ))}
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {pendingActions.map((act) => (
          <div key={act.id} className="pending-banner">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <ShieldAlert size={18} color="#f59e0b" />
              <div>
                <strong>敏感操作等待确认 [{act.actionType}]：</strong>
                <span>{act.description}</span>
              </div>
            </div>
            <div className="pending-actions">
              <button
                className="btn-sm btn-approve"
                onClick={() => void handleResolveAction(act.id, true)}
              >
                确认批准
              </button>
              <button
                className="btn-sm btn-reject"
                onClick={() => void handleResolveAction(act.id, false)}
              >
                拒绝
              </button>
            </div>
          </div>
        ))}

        <VoiceControlBar
          activeConvId={activeConvId}
          selectedProvider={resolveModelSelection().provider}
          streaming={streaming}
          speakRef={voiceSpeakRef}
          onSubmitVoiceText={(txt) => sendMessage(txt)}
          onWsTranscriptUser={(txt) => {
            const nowIso = new Date().toISOString()
            const uId = Date.now()
            const aId = uId + 1
            wsAssistantTempIdRef.current = aId
            setMessages((prev) => [
              ...prev,
              { id: uId, conversationId: activeConvId ?? 0, role: 'user', content: txt, createdAt: nowIso },
              { id: aId, conversationId: activeConvId ?? 0, role: 'assistant', content: '', createdAt: nowIso },
            ])
          }}
          onWsAssistantToken={(chunk) => {
            const aId = wsAssistantTempIdRef.current
            if (!aId) return
            setMessages((prev) => prev.map((m) => (m.id === aId ? { ...m, content: m.content + chunk } : m)))
          }}
          onWsConversationAssigned={(convId) => setActiveConvId(convId)}
          onWsDone={async (data) => {
            const convId = typeof data.conversationId === 'number' ? data.conversationId : activeConvId
            if (convId) {
              setActiveConvId(convId)
              const persisted = await api.messages(convId).catch(() => null)
              if (persisted) setMessages(persisted)
            }
            wsAssistantTempIdRef.current = null
            await onRefreshWorkspace().catch(() => {})
          }}
        />

        <form
          className="chat-input-bar"
          onSubmit={(e) => {
            e.preventDefault()
            void sendMessage()
          }}
        >
          <textarea
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                void sendMessage()
              }
            }}
            placeholder="输入指令或问题（Enter 发送，Shift+Enter 换行；或点右侧创建可暂停/恢复的 DAG 工单）..."
          />
          <button
            type="button"
            className="btn-dag-create"
            disabled={streaming || taskBusyAction !== null || !input.trim()}
            onClick={() => void handleCreateDagTask()}
            title="创建可暂停/恢复/单步重试的持久化 DAG 工作流任务"
          >
            <GitBranch size={15} />
            <span>{taskBusyAction === 'create' ? '规划中...' : 'DAG工单'}</span>
          </button>
          <button type="submit" disabled={streaming || !input.trim()}>
            <Send size={15} />
            <span>发送</span>
          </button>
        </form>
      </main>

      {inspectorOpen && (
      <aside className="inspector">
        <div className="inspector-tabs inspector-tabs-4">
          <button className={rightTab === 'todos' ? 'active' : ''} onClick={() => setRightTab('todos')}>
            待办 ({todos.length})
          </button>
          <button
            className={rightTab === 'memories' ? 'active' : ''}
            onClick={() => setRightTab('memories')}
          >
            记忆 ({memories.length + layeredMemories.length})
          </button>
          <button className={rightTab === 'tasks' ? 'active' : ''} onClick={() => setRightTab('tasks')}>
            任务 ({agentTasks.length})
          </button>
          <button className={rightTab === 'audit' ? 'active' : ''} onClick={() => setRightTab('audit')}>
            审计 ({auditLogs.length})
          </button>
        </div>

        <div className="inspector-body">
          {rightTab === 'todos' && (
            <>
              <form className="mini-form" onSubmit={handleAddTodo}>
                <input
                  value={newTodo}
                  onChange={(e) => setNewTodo(e.target.value)}
                  placeholder="新增待办..."
                />
                <button type="submit">添加</button>
              </form>
              {todos.map((t) => (
                <div key={t.id} className="card-item">
                  <div className="card-row">
                    <div
                      style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}
                      onClick={async () => {
                        await api.toggleTodo(t.id)
                        onTodosChange(await api.todos())
                      }}
                    >
                      {t.completed ? (
                        <CheckCircle2 size={16} color="#10b981" />
                      ) : (
                        <Circle size={16} color="#8fa3c0" />
                      )}
                      <span className={t.completed ? 'todo-done' : ''}>{t.title}</span>
                    </div>
                    <button
                      className="icon-btn"
                      title="删除待办"
                      onClick={() => setConfirmDeleteTodo(t)}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </>
          )}

          {rightTab === 'memories' && (
            <>
              <div className="tab-switch" style={{ marginBottom: 4 }}>
                <button
                  type="button"
                  className={memorySubTab === 'basic' ? 'active' : ''}
                  onClick={() => setMemorySubTab('basic')}
                >
                  基础偏好 ({memories.length})
                </button>
                <button
                  type="button"
                  className={memorySubTab === 'layered' ? 'active' : ''}
                  onClick={() => setMemorySubTab('layered')}
                >
                  分层记忆 ({layeredMemories.length})
                </button>
              </div>

              {memorySubTab === 'basic' ? (
                <>
                  <form className="mini-form" onSubmit={handleAddMemory}>
                    <input
                      value={newMemory}
                      onChange={(e) => setNewMemory(e.target.value)}
                      placeholder="新增长期偏好记忆..."
                    />
                    <button type="submit">保存</button>
                  </form>
                  {memories.map((m) => (
                    <div key={m.id} className="card-item">
                      <div className="card-row">
                        <span className="badge">{m.category}</span>
                        <button
                          className="icon-btn"
                          title="删除记忆"
                          onClick={() => setConfirmDeleteMemory(m)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                      <div>{m.content}</div>
                    </div>
                  ))}
                </>
              ) : (
                <>
                  <select
                    aria-label="过滤分层记忆层级"
                    className="provider-select"
                    value={layeredFilter}
                    onChange={(e) => setLayeredFilter(e.target.value)}
                  >
                    {LAYERED_MEMORY_LAYERS.map((layer) => (
                      <option key={layer} value={layer}>
                        层级：{layer === 'ALL' ? '全部' : layer}
                      </option>
                    ))}
                  </select>

                  <form className="layered-form" onSubmit={handleAddLayeredMemory}>
                    <input
                      value={newLayeredKey}
                      onChange={(e) => setNewLayeredKey(e.target.value)}
                      placeholder="记忆键 (可选，如 lighting_pref)"
                    />
                    <div className="mini-form">
                      <input
                        value={newLayeredContent}
                        onChange={(e) => setNewLayeredContent(e.target.value)}
                        placeholder="新增 USER_FACT 分层记忆..."
                      />
                      <button type="submit">写入</button>
                    </div>
                  </form>
                  {layeredError && (
                    <div className="error-banner" style={{ marginBottom: 0, padding: '6px 8px', fontSize: 12 }}>
                      {layeredError}
                    </div>
                  )}

                  {filteredLayeredMemories.length === 0 ? (
                    <div className="inspector-empty">当前层级暂无分层记忆记录。</div>
                  ) : (
                    filteredLayeredMemories.map((lm) => (
                      <div key={lm.id} className="card-item">
                        <div className="card-row">
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            <span className="badge">{lm.memoryLayer}</span>
                            {lm.memoryKey && <span className="badge">{lm.memoryKey}</span>}
                          </div>
                          <button
                            className="icon-btn"
                            title="删除分层记忆"
                            onClick={() => setConfirmDeleteLayered(lm)}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                        <div>{lm.content}</div>
                        <div style={{ fontSize: 11, color: 'var(--muted)' }}>
                          作用域：{lm.scopeRef || 'GLOBAL'} · 置信度：{lm.confidence.toFixed(2)}
                        </div>
                      </div>
                    ))
                  )}
                </>
              )}
            </>
          )}

          {rightTab === 'tasks' && (
            <>
              {agentTasks.length === 0 ? (
                <div className="inspector-empty">
                  暂无 Agent DAG 工单；可在底部输入目标点击“DAG工单”创建可管控任务。
                </div>
              ) : (
                agentTasks.map((t) => (
                  <div
                    key={t.id}
                    className={`card-item task-list-card ${activeTask?.id === t.id ? 'active' : ''}`}
                    onClick={() => void handleOpenTask(t.id)}
                  >
                    <div className="card-row">
                      <strong>#{t.id}</strong>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <span className="badge">{t.executionMode}</span>
                        <span
                          className={`badge ${
                            t.status === 'FAILED' || t.status === 'CANCELLED'
                              ? 'badge-danger'
                              : t.status === 'WAITING_APPROVAL' || t.status === 'PAUSED'
                                ? 'badge-warn'
                                : t.status === 'COMPLETED'
                                  ? 'badge-success'
                                  : ''
                          }`}
                        >
                          {t.status}
                        </span>
                      </div>
                    </div>
                    <div className="task-list-goal">{t.goal}</div>
                    <div style={{ fontSize: 11, color: 'var(--muted)' }}>
                      步骤：{t.steps.length} · 点击查看并控制工作流
                    </div>
                  </div>
                ))
              )}
            </>
          )}

          {rightTab === 'audit' &&
            auditLogs.map((log) => (
              <div key={log.id} className="card-item">
                <div className="card-row">
                  <strong>{log.action}</strong>
                  <span className={`badge ${log.riskLevel === 'SENSITIVE' ? 'badge-warn' : ''}`}>
                    {log.riskLevel}
                  </span>
                </div>
                <div style={{ color: '#8fa3c0', fontSize: 12 }}>{log.detail}</div>
              </div>
            ))}
        </div>
      </aside>
      )}

      <ConfirmDialog
        open={confirmDeleteConv !== null}
        title="确认删除对话"
        description={`确定要删除会话“${confirmDeleteConv?.title ?? ''}”及其消息记录吗？此操作不可恢复。`}
        confirmText="确认删除"
        loading={confirmBusy}
        onConfirm={() => void confirmDeleteConversation()}
        onCancel={() => setConfirmDeleteConv(null)}
      />

      <ConfirmDialog
        open={confirmDeleteTodo !== null}
        title="确认删除待办"
        description={`确定要删除待办“${confirmDeleteTodo?.title ?? ''}”吗？`}
        confirmText="确认删除"
        loading={confirmBusy}
        onConfirm={() => void confirmDeleteTodoItem()}
        onCancel={() => setConfirmDeleteTodo(null)}
      />

      <ConfirmDialog
        open={confirmDeleteMemory !== null}
        title="确认删除基础记忆"
        description={`确定要删除记忆“${confirmDeleteMemory?.content ?? ''}”吗？`}
        confirmText="确认删除"
        loading={confirmBusy}
        onConfirm={() => void confirmDeleteBasicMemory()}
        onCancel={() => setConfirmDeleteMemory(null)}
      />

      <ConfirmDialog
        open={confirmDeleteLayered !== null}
        title="确认删除分层记忆"
        description={`确定要删除分层记忆 [${confirmDeleteLayered?.memoryLayer ?? ''}] 吗？`}
        confirmText="确认删除"
        loading={confirmBusy}
        onConfirm={() => void confirmDeleteLayeredMemory()}
        onCancel={() => setConfirmDeleteLayered(null)}
      />
    </div>
  )
}
