import { FormEvent, useState } from 'react'
import { Bot } from 'lucide-react'
import { api, setToken } from '../api'
import type { UserInfo } from '../types'

interface AuthGateProps {
  onAuthenticated: (user: UserInfo) => Promise<void> | void
}

export function AuthGate({ onAuthenticated }: AuthGateProps) {
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [authError, setAuthError] = useState('')
  const [authLoading, setAuthLoading] = useState(false)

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
      await onAuthenticated(res.user)
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : '认证失败')
    } finally {
      setAuthLoading(false)
    }
  }

  return (
    <div className="auth-page">
      <form className="auth-card" onSubmit={handleAuth}>
        <div className="brand-row">
          <Bot size={26} color="#3b82f6" />
          <span>Project JARVIS</span>
        </div>
        <p className="auth-sub">
          个人与家庭 AI 中枢 · M2.5 统一工作台。首个注册账号将自动设为家庭管理员（ADMIN）。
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
