import { FormEvent, useEffect, useRef, useState } from 'react'
import {
  Bot,
  CheckCircle2,
  Circle,
  LogOut,
  MessageSquarePlus,
  RotateCcw,
  Send,
  ShieldAlert,
  Trash2,
} from 'lucide-react'
import { api, getToken, setToken, streamChat } from './api'
import type {
  AuditLog,
  ChatMessage,
  Conversation,
  MemoryItem,
  PendingAction,
  ProviderInfo,
  TodoItem,
  ToolCallRecord,
  UserInfo,
} from './types'

type UiChatMessage = ChatMessage & {
  isError?: boolean
  retryText?: string
}

const STARTER_PROMPTS = [
  '现在几点了？',
  '帮我记一个待办：整理家庭智能设备清单',
  '记住我喜欢书房保持柔和暖光',
  '帮我开门',
]

export default function App() {
  const [user, setUser] = useState<UserInfo | null>(null)
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [authError, setAuthError] = useState('')
  const [authLoading, setAuthLoading] = useState(false)

  const [providers, setProviders] = useState<ProviderInfo[]>([])
  const [selectedProvider, setSelectedProvider] = useState<string>('auto')
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [activeConvId, setActiveConvId] = useState<number | null>(null)
  const [messages, setMessages] = useState<UiChatMessage[]>([])
  const [input, setInput] = useState('')
  const [streaming, setStreaming] = useState(false)
  const [streamTools, setStreamTools] = useState<ToolCallRecord[]>([])

  const [rightTab, setRightTab] = useState<'todos' | 'memories' | 'audit'>('todos')
  const [todos, setTodos] = useState<TodoItem[]>([])
  const [newTodo, setNewTodo] = useState('')
  const [memories, setMemories] = useState<MemoryItem[]>([])
  const [newMemory, setNewMemory] = useState('')
  const [pendingActions, setPendingActions] = useState<PendingAction[]>([])
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([])

  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!getToken()) return
    api
      .me()
      .then((u) => {
        setUser(u)
        return refreshWorkspace()
      })
      .catch(() => {
        setToken(null)
      })
  }, [])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, streaming])

  async function refreshWorkspace() {
    const [prov, convs, td, mem, pend, logs] = await Promise.all([
      api.providers(),
      api.conversations(),
      api.todos(),
      api.memories(),
      api.pendingActions(),
      api.auditLogs(),
    ])
    setProviders(prov)
    setConversations(convs)
    setTodos(td)
    setMemories(mem)
    setPendingActions(pend)
    setAuditLogs(logs)
  }

  async function selectConversation(convId: number) {
    setActiveConvId(convId)
    const list = await api.messages(convId)
    setMessages(list)
  }

  async function handleAuth(e: FormEvent) {
    e.preventDefault()
    setAuthError('')
    setAuthLoading(true)
    try {
      const res =
        authMode === 'login'
          ? await api.login(username, password)
          : await api.register(username, password, displayName)
      setToken(res.token)
      setUser(res.user)
      await refreshWorkspace()
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : '认证失败')
    } finally {
      setAuthLoading(false)
    }
  }

  function handleLogout() {
    setToken(null)
    setUser(null)
    setAuthError('')
    setPassword('')
    setProviders([])
    setSelectedProvider('auto')
    setConversations([])
    setActiveConvId(null)
    setMessages([])
    setInput('')
    setStreaming(false)
    setStreamTools([])
    setRightTab('todos')
    setTodos([])
    setNewTodo('')
    setMemories([])
    setNewMemory('')
    setPendingActions([])
    setAuditLogs([])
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
    sendMessage(retryText)
  }

  async function sendMessage(overrideText?: string) {
    const text = (overrideText ?? input).trim()
    if (!text || streaming) return

    if (overrideText === undefined) {
      setInput('')
    }
    setStreaming(true)
    setStreamTools([])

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

    try {
      await streamChat(
        {
          conversationId: activeConvId ?? undefined,
          message: text,
          provider: selectedProvider === 'auto' ? undefined : selectedProvider,
        },
        {
          onConversation: (c) => {
            resolvedConvId = c.conversationId
            setActiveConvId(c.conversationId)
          },
          onTool: (tool) => {
            setStreamTools((prev) => [...prev, tool])
          },
          onToken: (chunk) => {
            setMessages((prev) =>
              prev.map((m) => (m.id === tempAssistantId ? { ...m, content: m.content + chunk } : m)),
            )
          },
          onDone: async (done) => {
            hasDone = true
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
                    }
                  : m,
              ),
            )
            setStreamTools([])
            await refreshWorkspace().catch(() => {})
            if (done.conversationId) {
              setActiveConvId(done.conversationId)
            }
          },
          onError: (msg) => {
            hasError = true
            setStreamTools([])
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
      const msg = err instanceof Error ? err.message : '请求失败'
      setMessages((prev) =>
        prev.map((m) =>
          m.id === tempAssistantId
            ? { ...m, content: `错误：${msg}`, isError: true, retryText: text }
            : m,
        ),
      )
    } finally {
      setStreaming(false)
      if (!hasError && hasDone && resolvedConvId) {
        api.messages(resolvedConvId).then(setMessages).catch(() => {})
      } else if (hasError && resolvedConvId) {
        api.conversations().then(setConversations).catch(() => {})
      }
    }
  }

  async function handleResolveAction(actionId: number, approve: boolean) {
    await api.resolveAction(actionId, approve)
    await refreshWorkspace()
    if (activeConvId) {
      setMessages(await api.messages(activeConvId))
    }
  }

  async function handleAddTodo(e: FormEvent) {
    e.preventDefault()
    if (!newTodo.trim()) return
    await api.createTodo(newTodo.trim())
    setNewTodo('')
    await refreshWorkspace()
  }

  async function handleAddMemory(e: FormEvent) {
    e.preventDefault()
    if (!newMemory.trim()) return
    await api.createMemory(newMemory.trim())
    setNewMemory('')
    await refreshWorkspace()
  }

  if (!user) {
    return (
      <div className="auth-page">
        <form className="auth-card" onSubmit={handleAuth}>
          <div className="brand-row">
            <Bot size={26} color="#3b82f6" />
            <span>Project JARVIS</span>
          </div>
          <p className="auth-sub">
            个人与家庭 AI 中枢 · 阶段一 MVP。首个注册账号将自动设为家庭管理员（ADMIN）。
          </p>

          <div className="tab-switch">
            <button
              type="button"
              className={authMode === 'login' ? 'active' : ''}
              onClick={() => {
                setAuthMode('login')
                setAuthError('')
              }}
            >
              登录
            </button>
            <button
              type="button"
              className={authMode === 'register' ? 'active' : ''}
              onClick={() => {
                setAuthMode('register')
                setAuthError('')
              }}
            >
              注册账号
            </button>
          </div>

          {authError && <div className="error-banner">{authError}</div>}

          <label className="field">
            <span>用户名</span>
            <input
              required
              minLength={2}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="例如 admin"
            />
          </label>

          {authMode === 'register' && (
            <label className="field">
              <span>显示昵称</span>
              <input
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="例如 主人"
              />
            </label>
          )}

          <label className="field">
            <span>密码（至少 6 位）</span>
            <input
              required
              type="password"
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="请输入密码"
            />
          </label>

          <button className="btn-primary" type="submit" disabled={authLoading}>
            {authLoading ? '处理中...' : authMode === 'login' ? '进入 JARVIS' : '创建并登录'}
          </button>
        </form>
      </div>
    )
  }

  const defaultProvider = providers.find((p) => p.active_by_default)

  return (
    <div className="layout">
      <aside className="sidebar">
        <div className="sidebar-head">
          <div className="brand-row" style={{ fontSize: 16 }}>
            <Bot size={20} color="#3b82f6" />
            <span>Project JARVIS</span>
          </div>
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
              onClick={() => selectConversation(conv.id)}
            >
              <span className="conv-title">{conv.title}</span>
              <button
                className="icon-btn"
                title="删除会话"
                onClick={async (e) => {
                  e.stopPropagation()
                  await api.deleteConversation(conv.id)
                  if (activeConvId === conv.id) {
                    setActiveConvId(null)
                    setMessages([])
                  }
                  setConversations(await api.conversations())
                }}
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>

        <div className="sidebar-foot">
          <div>
            <strong>{user.displayName}</strong>{' '}
            <span className="badge">{user.role}</span>
          </div>
          <button className="icon-btn" title="退出登录" onClick={handleLogout}>
            <LogOut size={16} />
          </button>
        </div>
      </aside>

      <main className="chat-main">
        <header className="chat-topbar">
          <div>
            <strong>对话中枢</strong>
            {defaultProvider && (
              <span className="badge" style={{ marginLeft: 10 }}>
                默认路由：{defaultProvider.name} ({defaultProvider.model})
              </span>
            )}
          </div>
          <select
            className="provider-select"
            value={selectedProvider}
            onChange={(e) => setSelectedProvider(e.target.value)}
          >
            <option value="auto">自动路由（推荐）</option>
            {providers.map((p) => (
              <option key={p.name} value={p.name} disabled={!p.configured}>
                {p.name} · {p.model} {!p.configured ? '(未配置 Key)' : ''}
              </option>
            ))}
          </select>
        </header>

        <div className="chat-messages">
          {messages.length === 0 ? (
            <div className="empty-state">
              <h3>你好，{user.displayName}</h3>
              <p>
                阶段一 MVP 已连接 MySQL、Spring Boot 与 FastAPI 统一模型路由。你可以直接对话，或点击下方示例测试工具调用与权限拦截：
              </p>
              <div className="prompt-chips">
                {STARTER_PROMPTS.map((p) => (
                  <button key={p} className="chip" onClick={() => sendMessage(p)}>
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
                  {m.provider && (
                    <div className="msg-meta">
                      <span>
                        {m.provider} / {m.model}
                      </span>
                    </div>
                  )}
                </div>
              )
            })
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
              <button className="btn-sm btn-approve" onClick={() => handleResolveAction(act.id, true)}>
                确认批准
              </button>
              <button className="btn-sm btn-reject" onClick={() => handleResolveAction(act.id, false)}>
                拒绝
              </button>
            </div>
          </div>
        ))}

        <form
          className="chat-input-bar"
          onSubmit={(e) => {
            e.preventDefault()
            sendMessage()
          }}
        >
          <textarea
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                sendMessage()
              }
            }}
            placeholder="输入指令或问题（Enter 发送，Shift+Enter 换行）..."
          />
          <button type="submit" disabled={streaming || !input.trim()}>
            <Send size={15} />
            <span>发送</span>
          </button>
        </form>
      </main>

      <aside className="inspector">
        <div className="inspector-tabs">
          <button className={rightTab === 'todos' ? 'active' : ''} onClick={() => setRightTab('todos')}>
            待办 ({todos.length})
          </button>
          <button
            className={rightTab === 'memories' ? 'active' : ''}
            onClick={() => setRightTab('memories')}
          >
            记忆 ({memories.length})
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
                        setTodos(await api.todos())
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
                      onClick={async () => {
                        await api.deleteTodo(t.id)
                        setTodos(await api.todos())
                      }}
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
                      onClick={async () => {
                        await api.deleteMemory(m.id)
                        setMemories(await api.memories())
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                  <div>{m.content}</div>
                </div>
              ))}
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
    </div>
  )
}
