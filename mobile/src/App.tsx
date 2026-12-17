import { useEffect, useMemo, useState } from 'react'
import {
  Bell,
  BookOpen,
  Camera,
  Home,
  MessageSquare,
  Mic,
  Settings,
  Volume2,
  Wifi,
  WifiOff,
} from 'lucide-react'
import {
  applyAppLifecycleTransition,
  detectMobilePlatform,
  resolveLayoutMode,
  type AppLifecycleState,
} from './platform/lifecycle'
import { JarvisMobileClient, type MobileDevice, type MobileScene } from './services/jarvisClient'

type TabKey = 'chat' | 'home' | 'cameras' | 'kb' | 'settings'

export default function App() {
  const [serverUrl, setServerUrl] = useState('http://127.0.0.1:8080')
  const [tab, setTab] = useState<TabKey>('home')
  const [lifecycle, setLifecycle] = useState<AppLifecycleState>(() => ({
    platform: detectMobilePlatform(typeof navigator !== 'undefined' ? navigator.userAgent : ''),
    layoutMode: resolveLayoutMode(typeof window !== 'undefined' ? window.innerWidth : 390),
    inBackground: false,
    voiceListeningActive: false,
    pausedBySystem: false,
    reconnectAttempt: 0,
    lastStatusMessage: '就绪',
  }))

  const client = useMemo(
    () =>
      new JarvisMobileClient({
        baseUrl: serverUrl,
        deviceId: `mobile-${lifecycle.platform}-01`,
        platform:
          lifecycle.layoutMode === 'tablet'
            ? 'TABLET'
            : lifecycle.platform === 'ios'
            ? 'IOS'
            : lifecycle.platform === 'android'
            ? 'ANDROID'
            : 'WEB',
      }),
    [serverUrl, lifecycle.platform, lifecycle.layoutMode]
  )

  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [loggedInUser, setLoggedInUser] = useState<string | null>(null)
  const [online, setOnline] = useState(true)
  const [devices, setDevices] = useState<MobileDevice[]>([])
  const [scenes, setScenes] = useState<MobileScene[]>([])
  const [notifications, setNotifications] = useState<Array<{ id: number; title: string; content: string }>>([])
  const [kbs, setKbs] = useState<Array<{ id: number; name: string; description?: string }>>([])
  const [cameras, setCameras] = useState<Array<{ deviceKey: string; name: string; streamStatus?: string }>>([])
  const [chatInput, setChatInput] = useState('')
  const [messages, setMessages] = useState<Array<{ role: 'user' | 'assistant'; text: string }>>([])
  const [statusMsg, setStatusMsg] = useState('')

  useEffect(() => {
    const onResize = () =>
      setLifecycle((p) => ({ ...p, layoutMode: resolveLayoutMode(window.innerWidth) }))
    const onVisibility = () =>
      setLifecycle((p) => applyAppLifecycleTransition(p, document.visibilityState === 'hidden'))
    window.addEventListener('resize', onResize)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('resize', onResize)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])

  async function refreshAll() {
    try {
      const [ov, cams, kbList, notifs] = await Promise.all([
        client.request<{ devices: MobileDevice[]; scenes: MobileScene[] }>('/api/smart-home/overview'),
        client.request<Array<{ deviceKey: string; name: string; streamStatus?: string }>>('/api/smart-home/cameras'),
        client.request<Array<{ id: number; name: string; description?: string }>>('/api/knowledge/bases'),
        client.request<Array<{ id: number; title: string; content: string }>>('/api/family/notifications'),
      ])
      setDevices(ov.devices ?? [])
      setScenes(ov.scenes ?? [])
      setCameras(cams ?? [])
      setKbs(kbList ?? [])
      setNotifications(notifs ?? [])
      setOnline(true)
    } catch (e) {
      setOnline(false)
      setStatusMsg(e instanceof Error ? e.message : '连接家庭服务端失败')
    }
  }

  async function handleLogin() {
    try {
      client.setBaseUrl(serverUrl)
      const s = await client.login(username, password)
      setLoggedInUser(`${s.user.displayName} (${s.user.role})`)
      setStatusMsg('移动端已安全接入家庭中枢')
      await refreshAll()
    } catch (e) {
      setStatusMsg(e instanceof Error ? e.message : '登录失败')
    }
  }

  async function handleSendChat() {
    const text = chatInput.trim()
    if (!text) return
    setChatInput('')
    setMessages((prev) => [...prev, { role: 'user', text }])
    try {
      const res = await client.request<{ assistantMessage?: { content?: string } }>('/api/chat/send', {
        method: 'POST',
        body: JSON.stringify({ message: text }),
      })
      const reply = res.assistantMessage?.content || '已完成处理'
      setMessages((prev) => [...prev, { role: 'assistant', text: reply }])
    } catch (e) {
      setStatusMsg(e instanceof Error ? e.message : '对话请求失败')
    }
  }

  function handleVoiceInput() {
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
    if (!SpeechRec) {
      setStatusMsg('当前 WebView 不支持原生 SpeechRecognition，请使用文本或音频输入')
      return
    }
    const rec = new SpeechRec()
    rec.lang = 'zh-CN'
    setLifecycle((p) => ({ ...p, voiceListeningActive: true }))
    rec.onresult = (ev: any) => {
      const transcript = ev?.results?.[0]?.[0]?.transcript || ''
      if (transcript) setChatInput(transcript)
    }
    rec.onend = () => setLifecycle((p) => ({ ...p, voiceListeningActive: false }))
    rec.start()
  }

  function speakLatestReply() {
    const last = [...messages].reverse().find((m) => m.role === 'assistant')
    if (!last || !('speechSynthesis' in window)) return
    window.speechSynthesis.cancel()
    window.speechSynthesis.speak(new SpeechSynthesisUtterance(last.text))
  }

  const isTablet = lifecycle.layoutMode === 'tablet'

  return (
    <div className={`mobile-shell ${isTablet ? 'layout-tablet' : 'layout-phone'}`}>
      <header className="m-header">
        <div>
          <strong>JARVIS {isTablet ? '平板视图' : '移动视图'}</strong>
          <small>{lifecycle.platform.toUpperCase()} · {lifecycle.lastStatusMessage}</small>
        </div>
        <span className={`m-pill ${online ? 'ok' : 'off'}`}>
          {online ? <Wifi size={14} /> : <WifiOff size={14} />}
          {online ? '已连接' : '离线重连中'}
        </span>
      </header>

      {!loggedInUser ? (
        <section className="m-card m-login">
          <h2>连接家庭 JARVIS 服务器</h2>
          <label>
            家庭服务器地址
            <input value={serverUrl} onChange={(e) => setServerUrl(e.target.value)} />
          </label>
          <label>
            用户名
            <input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="用户名" />
          </label>
          <label>
            密码
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="密码" />
          </label>
          <button type="button" className="m-btn primary" onClick={handleLogin}>
            登录并绑定设备会话
          </button>
          {statusMsg && <p className="m-notice">{statusMsg}</p>}
        </section>
      ) : (
        <div className="m-body">
          <nav className="m-nav">
            {[
              ['home', '家居场景', Home],
              ['chat', 'AI 语音', MessageSquare],
              ['cameras', '摄像头', Camera],
              ['kb', '知识通知', BookOpen],
              ['settings', '设置', Settings],
            ].map(([key, label, Icon]: any) => (
              <button
                key={key}
                type="button"
                className={tab === key ? 'active' : ''}
                onClick={() => setTab(key as TabKey)}
              >
                <Icon size={18} />
                <span>{label}</span>
              </button>
            ))}
          </nav>

          <main className="m-main">
            {statusMsg && <div className="m-notice">{statusMsg}</div>}
            {tab === 'home' && (
              <section className="m-grid">
                <div className="m-card">
                  <h3>一键场景</h3>
                  <div className="m-chips">
                    {scenes.map((sc) => (
                      <button
                        key={sc.sceneKey}
                        type="button"
                        className="m-btn"
                        onClick={() =>
                          client
                            .request(`/api/smart-home/scenes/${sc.sceneKey}/activate`, { method: 'POST' })
                            .then(() => {
                              setStatusMsg(`已触发场景: ${sc.name}`)
                              return refreshAll()
                            })
                        }
                      >
                        {sc.name}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="m-card">
                  <h3>设备控制 ({devices.length})</h3>
                  <div className="m-device-grid">
                    {devices.map((d) => {
                      const powerOn = Boolean(d.state?.power ?? d.state?.on)
                      return (
                        <div key={d.deviceKey} className="m-device-tile">
                          <strong>{d.name}</strong>
                          <small>{d.roomCode} · {d.online ? (powerOn ? '开启' : '关闭') : '离线'}</small>
                          <button
                            type="button"
                            className="m-btn"
                            disabled={!d.online}
                            onClick={() =>
                              client
                                .request(`/api/smart-home/devices/${d.deviceKey}/control`, {
                                  method: 'POST',
                                  body: JSON.stringify({ command: { power: !powerOn }, source: 'MOBILE_APP' }),
                                })
                                .then(refreshAll)
                            }
                          >
                            {powerOn ? '关闭' : '开启'}
                          </button>
                        </div>
                      )
                    })}
                  </div>
                </div>
              </section>
            )}

            {tab === 'chat' && (
              <section className="m-card">
                <div className="m-chat-log">
                  {messages.map((m, i) => (
                    <div key={i} className={`m-msg ${m.role}`}>
                      {m.text}
                    </div>
                  ))}
                </div>
                <div className="m-chat-bar">
                  <input
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="语音或输入家庭指令..."
                  />
                  <button type="button" className="m-btn" onClick={handleVoiceInput} title="语音输入">
                    <Mic size={16} />
                  </button>
                  <button type="button" className="m-btn" onClick={speakLatestReply} title="语音播报">
                    <Volume2 size={16} />
                  </button>
                  <button type="button" className="m-btn primary" onClick={handleSendChat}>
                    发送
                  </button>
                </div>
              </section>
            )}

            {tab === 'cameras' && (
              <section className="m-card">
                <h3>家庭摄像头接入（RTSP/ONVIF/Frigate 预留）</h3>
                {cameras.length === 0 ? (
                  <p>当前暂无实流摄像头；已预留统一授权接入接口。</p>
                ) : (
                  cameras.map((c) => (
                    <div key={c.deviceKey} className="m-device-tile">
                      <strong>{c.name}</strong>
                      <small>{c.streamStatus || 'RESERVED / 未接入实流'}</small>
                    </div>
                  ))
                )}
              </section>
            )}

            {tab === 'kb' && (
              <section className="m-grid">
                <div className="m-card">
                  <h3><BookOpen size={16} /> 知识库 ({kbs.length})</h3>
                  {kbs.map((k) => (
                    <div key={k.id} className="m-list-row">
                      <strong>{k.name}</strong>
                      <small>{k.description || '已授权知识库'}</small>
                    </div>
                  ))}
                </div>
                <div className="m-card">
                  <h3><Bell size={16} /> 家庭通知 ({notifications.length})</h3>
                  {notifications.map((n) => (
                    <div key={n.id} className="m-list-row">
                      <strong>{n.title}</strong>
                      <small>{n.content}</small>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {tab === 'settings' && (
              <section className="m-card">
                <h3>连接与移动端平台策略</h3>
                <p>当前账号：{loggedInUser}</p>
                <p>服务端地址：{serverUrl}</p>
                <p>布局模式：{lifecycle.layoutMode}（&lt;768px 手机单栏 / ≥768px 平板双栏）</p>
                <p>iOS 限制说明：后台自动停用持续麦克风拾音；Token 过期时自动调用 `/api/auth/refresh` 续签。</p>
                <button type="button" className="m-btn" onClick={() => client.refreshAccessToken().then(() => setStatusMsg('会话刷新成功'))}>
                  立即测试 Refresh Token
                </button>
              </section>
            )}
          </main>
        </div>
      )}
    </div>
  )
}
