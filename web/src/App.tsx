import { useEffect, useRef, useState } from 'react'
import { Bot, BookOpen, Box, Calendar, Cpu, Home, LogOut, MessageSquare, Settings, Tablet } from 'lucide-react'
import { api, getToken, setToken } from './api'
import { AuthGate } from './components/AuthGate'
import { ChatWorkflowPage, type TurnExtraData } from './pages/ChatWorkflowPage'
import { ControlPanelPage } from './pages/ControlPanelPage'
import { DioramaPage } from './pages/DioramaPage'
import { FamilyPage } from './pages/FamilyPage'
import { KnowledgePage } from './pages/KnowledgePage'
import { ModelsPage } from './pages/ModelsPage'
import { SmartHomePage } from './pages/SmartHomePage'
import type {
  AgentTaskView,
  AuditLog,
  Conversation,
  KnowledgeBaseView,
  LayeredMemoryView,
  MemoryItem,
  ModelProviderView,
  PendingAction,
  ProviderInfo,
  TodoItem,
  UserInfo,
} from './types'

type ActiveView = 'chat' | 'smart-home' | 'control-panel' | 'home-3d' | 'diorama' | 'family' | 'models' | 'knowledge'

function parseViewFromHash(): ActiveView {
  const hash = window.location.hash.replace(/^#\/?/, '')
  if (hash === 'smart-home') return 'smart-home'
  if (hash === 'control-panel') return 'control-panel'
  if (hash === 'home-3d' || hash === 'diorama') return 'home-3d'
  if (hash === 'family') return 'family'
  if (hash === 'models') return 'models'
  if (hash === 'knowledge') return 'knowledge'
  return 'chat'
}

export default function App() {
  const [user, setUser] = useState<UserInfo | null>(null)
  const [activeView, setActiveView] = useState<ActiveView>(() => parseViewFromHash())
  const [settingsMenuOpen, setSettingsMenuOpen] = useState(false)
  const settingsRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!settingsMenuOpen) return
    const onDocClick = (e: MouseEvent) => {
      if (settingsRef.current && !settingsRef.current.contains(e.target as Node)) {
        setSettingsMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', onDocClick)
    return () => document.removeEventListener('mousedown', onDocClick)
  }, [settingsMenuOpen])

  const [managedProviders, setManagedProviders] = useState<ModelProviderView[]>([])
  const [envProviders, setEnvProviders] = useState<ProviderInfo[]>([])
  const [knowledgeBases, setKnowledgeBases] = useState<KnowledgeBaseView[]>([])
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [todos, setTodos] = useState<TodoItem[]>([])
  const [memories, setMemories] = useState<MemoryItem[]>([])
  const [layeredMemories, setLayeredMemories] = useState<LayeredMemoryView[]>([])
  const [agentTasks, setAgentTasks] = useState<AgentTaskView[]>([])
  const [pendingActions, setPendingActions] = useState<PendingAction[]>([])
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([])

  // 提升对话/工作流会话态至顶层，确保切换至模型管理/知识库页签再切回时保留本轮 Citations 与 DAG 状态
  const [activeConvId, setActiveConvId] = useState<number | null>(null)
  const [activeTask, setActiveTask] = useState<AgentTaskView | null>(null)
  const [selectedKbIds, setSelectedKbIds] = useState<number[]>([])
  const [selectedModelTarget, setSelectedModelTarget] = useState<string>('auto')
  const [sceneKey, setSceneKey] = useState<string>('')
  const [executionMode, setExecutionMode] = useState<'' | 'FAST' | 'DAG'>('')
  const turnExtrasRef = useRef<Record<number, TurnExtraData>>({})

  useEffect(() => {
    const onHashChange = () => setActiveView(parseViewFromHash())
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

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

  function navigateTo(view: ActiveView) {
    setActiveView(view)
    window.location.hash = `#/${view}`
  }

  async function refreshModels() {
    try {
      const res = await api.modelProviders()
      setManagedProviders(res.providers ?? [])
      setEnvProviders(res.envProviders ?? [])
    } catch {
      const legacy = await api.providers().catch(() => [])
      setEnvProviders(legacy)
    }
  }

  async function refreshKnowledgeBases() {
    const kbs = await api.knowledgeBases().catch(() => [])
    setKnowledgeBases(kbs)
  }

  async function refreshWorkspace() {
    const [, , convs, td, mem, layered, tasks, pend, logs] = await Promise.all([
      refreshModels(),
      refreshKnowledgeBases(),
      api.conversations(),
      api.todos(),
      api.memories(),
      api.layeredMemories().catch(() => []),
      api.agentTasks().catch(() => []),
      api.pendingActions(),
      api.auditLogs(),
    ])
    setConversations(convs)
    setTodos(td)
    setMemories(mem)
    setLayeredMemories(layered)
    setAgentTasks(tasks)
    setPendingActions(pend)
    setAuditLogs(logs)
  }

  async function handleAuthenticated(authedUser: UserInfo) {
    setUser(authedUser)
    await refreshWorkspace()
  }

  function handleLogout() {
    setToken(null)
    setUser(null)
    setManagedProviders([])
    setEnvProviders([])
    setKnowledgeBases([])
    setConversations([])
    setTodos([])
    setMemories([])
    setLayeredMemories([])
    setAgentTasks([])
    setPendingActions([])
    setAuditLogs([])
    setActiveConvId(null)
    setActiveTask(null)
    setSelectedKbIds([])
    setSelectedModelTarget('auto')
    setSceneKey('')
    setExecutionMode('')
    turnExtrasRef.current = {}
  }

  if (!user) {
    if (activeView === 'diorama' || activeView === 'home-3d' && window.location.hash.includes('diorama')) {
      return <DioramaPage standalone onBack={() => navigateTo('chat')} />
    }
    return <AuthGate onAuthenticated={handleAuthenticated} />
  }

  return (
    <div className="app-shell">
      <header className="global-nav">
        <div className="nav-left">
          <div className="brand-row" style={{ fontSize: 16 }}>
            <Bot size={20} color="#3b82f6" />
            <span>Project JARVIS</span>
          </div>
          <nav className="nav-tabs" aria-label="主导航">
            <button
              type="button"
              className={`nav-tab ${activeView === 'chat' ? 'active' : ''}`}
              onClick={() => navigateTo('chat')}
            >
              <MessageSquare size={15} />
              <span>对话与工作流</span>
            </button>
            <button
              type="button"
              className={`nav-tab ${activeView === 'smart-home' ? 'active' : ''}`}
              onClick={() => navigateTo('smart-home')}
            >
              <Home size={15} />
              <span>智能家居</span>
            </button>
            <button
              type="button"
              className={`nav-tab ${activeView === 'control-panel' ? 'active' : ''}`}
              onClick={() => navigateTo('control-panel')}
            >
              <Tablet size={15} />
              <span>中控屏</span>
            </button>
            <button
              type="button"
              className={`nav-tab ${activeView === 'home-3d' || activeView === 'diorama' ? 'active' : ''}`}
              onClick={() => navigateTo('home-3d')}
            >
              <Box size={15} />
              <span>3D 空间</span>
            </button>
            <button
              type="button"
              className={`nav-tab ${activeView === 'family' ? 'active' : ''}`}
              onClick={() => navigateTo('family')}
            >
              <Calendar size={15} />
              <span>家庭与教育</span>
            </button>
          </nav>
        </div>

        <div className="nav-right">
          {pendingActions.length > 0 && (
            <button
              type="button"
              className="badge badge-warn nav-pending-pill"
              onClick={() => navigateTo('chat')}
            >
              待审批 {pendingActions.length}
            </button>
          )}
          <span className="nav-user">
            <strong>{user.displayName}</strong> <span className="badge">{user.role}</span>
          </span>
          <div className="nav-settings-anchor" ref={settingsRef}>
            <button
              type="button"
              className={`icon-btn ${settingsMenuOpen || activeView === 'models' || activeView === 'knowledge' ? 'active' : ''}`}
              title="系统设置（模型管理 / 知识库）"
              aria-label="系统设置"
              onClick={() => setSettingsMenuOpen((v) => !v)}
            >
              <Settings size={16} />
            </button>
            {settingsMenuOpen && (
              <div className="nav-settings-menu">
                <button
                  type="button"
                  className={activeView === 'models' ? 'active' : ''}
                  onClick={() => {
                    navigateTo('models')
                    setSettingsMenuOpen(false)
                  }}
                >
                  <Cpu size={14} />
                  <span>模型管理</span>
                </button>
                <button
                  type="button"
                  className={activeView === 'knowledge' ? 'active' : ''}
                  onClick={() => {
                    navigateTo('knowledge')
                    setSettingsMenuOpen(false)
                  }}
                >
                  <BookOpen size={14} />
                  <span>知识库</span>
                </button>
              </div>
            )}
          </div>
          <button type="button" className="icon-btn" title="退出登录" onClick={handleLogout}>
            <LogOut size={16} />
          </button>
        </div>
      </header>

      <div className="app-content">
        {activeView === 'chat' && (
          <ChatWorkflowPage
            user={user}
            managedProviders={managedProviders}
            envProviders={envProviders}
            knowledgeBases={knowledgeBases}
            conversations={conversations}
            todos={todos}
            memories={memories}
            layeredMemories={layeredMemories}
            agentTasks={agentTasks}
            pendingActions={pendingActions}
            auditLogs={auditLogs}
            activeConvId={activeConvId}
            activeTask={activeTask}
            selectedKbIds={selectedKbIds}
            selectedModelTarget={selectedModelTarget}
            sceneKey={sceneKey}
            executionMode={executionMode}
            turnExtrasRef={turnExtrasRef}
            onActiveConvIdChange={setActiveConvId}
            onActiveTaskChange={setActiveTask}
            onSelectedKbIdsChange={setSelectedKbIds}
            onSelectedModelTargetChange={setSelectedModelTarget}
            onSceneKeyChange={setSceneKey}
            onExecutionModeChange={setExecutionMode}
            onRefreshWorkspace={refreshWorkspace}
            onConversationsChange={setConversations}
            onTodosChange={setTodos}
            onMemoriesChange={setMemories}
            onLayeredMemoriesChange={setLayeredMemories}
          />
        )}
        {activeView === 'smart-home' && (
          <SmartHomePage
            userRole={user.role}
            pendingActions={pendingActions}
            onPendingActionsChanged={async () => {
              setPendingActions(await api.pendingActions())
            }}
            onOpen3D={() => navigateTo('home-3d')}
          />
        )}
        {activeView === 'control-panel' && (
          <ControlPanelPage
            userRole={user.role}
            pendingActions={pendingActions}
            onPendingActionsChanged={async () => {
              setPendingActions(await api.pendingActions())
            }}
            onOpenVoiceChat={() => navigateTo('chat')}
          />
        )}
        {(activeView === 'home-3d' || activeView === 'diorama') && <DioramaPage />}
        {activeView === 'family' && (
          <FamilyPage
            userRole={user.role}
            onAuthContextUpdated={async (auth) => {
              setToken(auth.token)
              setUser(auth.user)
              await refreshWorkspace()
            }}
          />
        )}
        {activeView === 'models' && (
          <ModelsPage
            providers={managedProviders}
            envProviders={envProviders}
            userRole={user.role}
            onProvidersChanged={refreshModels}
          />
        )}
        {activeView === 'knowledge' && (
          <KnowledgePage
            knowledgeBases={knowledgeBases}
            onKnowledgeBasesChanged={refreshKnowledgeBases}
          />
        )}
      </div>
    </div>
  )
}
