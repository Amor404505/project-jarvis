import { useCallback, useEffect, useState } from 'react'
import { Bell, BookOpenCheck, Calendar, Camera, Check, Plus, ShieldCheck, Trash2 } from 'lucide-react'
import { api } from '../api'
import type {
  CameraVisionPolicyView,
  EduExerciseView,
  EduMistakeView,
  EduProfileView,
  FamilyEventView,
  FamilyNotificationView,
} from '../types'

interface FamilyPageProps {
  userRole: string
}

export function FamilyPage({ userRole }: FamilyPageProps) {
  const isAdmin = userRole.toUpperCase() === 'ADMIN'
  const isChild = userRole.toUpperCase() === 'CHILD'
  const [tab, setTab] = useState<'schedule' | 'education' | 'vision'>('schedule')
  const [events, setEvents] = useState<FamilyEventView[]>([])
  const [notifications, setNotifications] = useState<FamilyNotificationView[]>([])
  const [profiles, setProfiles] = useState<EduProfileView[]>([])
  const [selectedProfileId, setSelectedProfileId] = useState<number | null>(null)
  const [exercises, setExercises] = useState<EduExerciseView[]>([])
  const [mistakes, setMistakes] = useState<EduMistakeView[]>([])
  const [visionPolicy, setVisionPolicy] = useState<CameraVisionPolicyView | null>(null)
  const [visionResult, setVisionResult] = useState<string | null>(null)

  const [eventTitle, setEventTitle] = useState('')
  const [childName, setChildName] = useState('')
  const [gradeLevel, setGradeLevel] = useState('三年级')
  const [subject, setSubject] = useState('MATH')
  const [answerMap, setAnswerMap] = useState<Record<number, string>>({})
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const loadBase = useCallback(async () => {
    try {
      const [evs, notifs, profs, vp] = await Promise.all([
        api.familyEvents(),
        api.familyNotifications(),
        api.eduProfiles(),
        api.petVisionPolicy('living_cam').catch(() => null),
      ])
      setEvents(evs)
      setNotifications(notifs)
      setProfiles(profs)
      if (vp) setVisionPolicy(vp)
      if (profs.length > 0 && !selectedProfileId) {
        setSelectedProfileId(profs[0].id)
      }
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : '加载家庭与教育数据失败')
    }
  }, [selectedProfileId])

  useEffect(() => {
    void loadBase()
  }, [loadBase])

  useEffect(() => {
    if (!selectedProfileId) return
    Promise.all([api.eduExercises(selectedProfileId), api.eduMistakes(selectedProfileId)])
      .then(([exs, mks]) => {
        setExercises(exs)
        setMistakes(mks)
      })
      .catch(() => {})
  }, [selectedProfileId])

  async function handleAddEvent() {
    if (!eventTitle.trim()) return
    try {
      await api.createFamilyEvent({ title: eventTitle.trim(), category: 'FAMILY' })
      setEventTitle('')
      setNotice('家庭日程已创建并设置自动提醒')
      await loadBase()
    } catch (e) {
      setError(e instanceof Error ? e.message : '创建日程失败')
    }
  }

  async function handleCreateProfile() {
    if (!childName.trim()) return
    try {
      const p = await api.createEduProfile({
        childName: childName.trim(),
        ageYears: 8,
        gradeLevel,
        dailyLimitMinutes: 45,
      })
      setChildName('')
      setSelectedProfileId(p.id)
      setNotice('儿童学习档案已创建（默认启用内容安全防护）')
      await loadBase()
    } catch (e) {
      setError(e instanceof Error ? e.message : '创建学习档案失败')
    }
  }

  async function handleGenerateExercise() {
    if (!selectedProfileId) return
    try {
      await api.generateEduExercise({ profileId: selectedProfileId, subject })
      setExercises(await api.eduExercises(selectedProfileId))
      setNotice('已生成引导式练习题')
    } catch (e) {
      setError(e instanceof Error ? e.message : '生成题目失败')
    }
  }

  async function handleSubmitAnswer(exId: number) {
    const ans = (answerMap[exId] ?? '').trim()
    if (!ans || !selectedProfileId) return
    try {
      const updated = await api.submitEduAnswer(exId, ans)
      setNotice(updated.feedback ?? '已完成批改')
      const [exs, mks] = await Promise.all([
        api.eduExercises(selectedProfileId),
        api.eduMistakes(selectedProfileId),
      ])
      setExercises(exs)
      setMistakes(mks)
    } catch (e) {
      setError(e instanceof Error ? e.message : '提交答案失败')
    }
  }

  async function handleToggleVisionAuth(patch: Partial<CameraVisionPolicyView>) {
    try {
      const updated = await api.updatePetVisionPolicy('living_cam', patch)
      setVisionPolicy(updated)
      setNotice('摄像头宠物视觉隐私策略已更新')
    } catch (e) {
      setError(e instanceof Error ? e.message : '更新策略失败')
    }
  }

  async function handleTestPetVision() {
    try {
      const res = await api.analyzePetVision('living_cam', 'playing')
      setVisionResult(`${String(res.activity_label ?? res.status)}（置信度 ${String(res.confidence ?? '--')}） · ${String(res.medical_disclaimer ?? '')}`)
    } catch (e) {
      setError(e instanceof Error ? e.message : '视觉分析受隐私或授权策略拦截')
    }
  }

  return (
    <div className="sh-page">
      <div className="sh-header-bar">
        <div>
          <h2 style={{ margin: 0, fontSize: 19 }}>家庭管理、儿童教育与摄像头隐私中心</h2>
          <p className="page-sub" style={{ marginTop: 4 }}>
            家庭日程提醒 · 多端通知同步 · 分龄引导式学习与错题本 · 独立摄像头宠物视觉隐私管控
          </p>
        </div>
        <div className="sh-subtabs" style={{ margin: 0 }}>
          <button type="button" className={tab === 'schedule' ? 'active' : ''} onClick={() => setTab('schedule')}>
            <Calendar size={14} /> 日程与通知
          </button>
          <button type="button" className={tab === 'education' ? 'active' : ''} onClick={() => setTab('education')}>
            <BookOpenCheck size={14} /> 儿童教育
          </button>
          {!isChild && (
            <button type="button" className={tab === 'vision' ? 'active' : ''} onClick={() => setTab('vision')}>
              <Camera size={14} /> 宠物视觉隐私
            </button>
          )}
        </div>
      </div>

      {error && <div className="error-banner">{error}</div>}
      {notice && <div className="notice-banner">{notice}</div>}

      {tab === 'schedule' && (
        <div className="sh-energy-grid">
          <div className="sh-panel-card">
            <h3 style={{ marginTop: 0, fontSize: 15 }}>家庭日程与定时提醒</h3>
            <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
              <input
                value={eventTitle}
                onChange={(e) => setEventTitle(e.target.value)}
                placeholder="新增家庭日程（如：周六给滤芯换新）..."
              />
              <button type="button" className="btn-primary" style={{ width: 'auto' }} onClick={() => void handleAddEvent()}>
                <Plus size={14} /> 添加
              </button>
            </div>
            <div className="sh-log-list">
              {events.map((ev) => (
                <div key={ev.id} className="card-row sh-log-row">
                  <span>
                    <span className="badge" style={{ marginRight: 6 }}>{ev.status}</span>
                    <strong>{ev.title}</strong>
                  </span>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {ev.status !== 'COMPLETED' && (
                      <button type="button" className="btn-xs" onClick={async () => { await api.completeFamilyEvent(ev.id); await loadBase() }}>
                        <Check size={12} /> 完成
                      </button>
                    )}
                    <button type="button" className="icon-btn" onClick={async () => { await api.deleteFamilyEvent(ev.id); await loadBase() }}>
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="sh-panel-card">
            <h3 style={{ marginTop: 0, fontSize: 15 }}>
              <Bell size={14} style={{ marginRight: 6 }} />
              多端家庭通知中心 ({notifications.length})
            </h3>
            <div className="sh-log-list">
              {notifications.map((n) => (
                <div key={n.id} className="card-row sh-log-row">
                  <div>
                    <strong>{n.title}</strong>
                    <div className="muted-xs">{n.content}</div>
                  </div>
                  {!n.readFlag ? (
                    <button type="button" className="btn-xs" onClick={async () => { await api.markNotificationRead(n.id); await loadBase() }}>
                      标为已读
                    </button>
                  ) : (
                    <span className="muted-xs">已读</span>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'education' && (
        <div className="sh-energy-grid">
          <div className="sh-panel-card">
            <h3 style={{ marginTop: 0, fontSize: 15 }}>儿童学习档案与出题</h3>
            <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
              <input value={childName} onChange={(e) => setChildName(e.target.value)} placeholder="孩子昵称..." />
              <select value={gradeLevel} onChange={(e) => setGradeLevel(e.target.value)}>
                {['一年级', '二年级', '三年级', '四年级', '五年级', '六年级'].map((g) => (
                  <option key={g} value={g}>{g}</option>
                ))}
              </select>
              <button type="button" className="btn-secondary" onClick={() => void handleCreateProfile()}>
                创建档案
              </button>
            </div>
            {profiles.length > 0 && (
              <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
                <select value={selectedProfileId ?? ''} onChange={(e) => setSelectedProfileId(Number(e.target.value))}>
                  {profiles.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.childName} ({p.gradeLevel} · 已学 {p.usedTodayMinutes}/{p.dailyLimitMinutes} 分钟)
                    </option>
                  ))}
                </select>
                <select value={subject} onChange={(e) => setSubject(e.target.value)}>
                  <option value="MATH">数学</option>
                  <option value="CHINESE">语文</option>
                  <option value="ENGLISH">英语</option>
                </select>
                <button type="button" className="btn-sm btn-accent" onClick={() => void handleGenerateExercise()}>
                  生成引导练习题
                </button>
              </div>
            )}
            <div className="sh-log-list">
              {exercises.map((ex) => (
                <div key={ex.id} className="card-item">
                  <div><strong>[{ex.subject}] {ex.question}</strong></div>
                  <div className="muted-xs" style={{ margin: '4px 0' }}>{ex.referenceHint}</div>
                  {ex.status === 'GRADED' ? (
                    <div className="muted-xs">作答：{ex.studentAnswer} · {ex.feedback}</div>
                  ) : (
                    <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                      <input
                        value={answerMap[ex.id] ?? ''}
                        onChange={(e) => setAnswerMap((prev) => ({ ...prev, [ex.id]: e.target.value }))}
                        placeholder="输入你的思考答案..."
                      />
                      <button type="button" className="btn-xs btn-accent" onClick={() => void handleSubmitAnswer(ex.id)}>
                        提交批改
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="sh-panel-card">
            <h3 style={{ marginTop: 0, fontSize: 15 }}>错题本与引导回顾 ({mistakes.length})</h3>
            <div className="sh-log-list">
              {mistakes.map((m) => (
                <div key={m.id} className="card-row sh-log-row">
                  <div>
                    <strong>{m.question}</strong>
                    <div className="muted-xs">原答：{m.studentAnswer} · {m.guidanceNote}</div>
                  </div>
                  {m.mastered ? (
                    <span className="badge badge-success">已掌握</span>
                  ) : (
                    <button type="button" className="btn-xs" onClick={async () => { await api.markMistakeMastered(m.id); if (selectedProfileId) setMistakes(await api.eduMistakes(selectedProfileId)) }}>
                      标记掌握
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'vision' && !isChild && (
        <div className="sh-panel-card">
          <h3 style={{ marginTop: 0, fontSize: 15 }}>
            <ShieldCheck size={15} style={{ marginRight: 6 }} />
            独立摄像头宠物视觉模块（默认关闭，需管理员显式授权）
          </h3>
          <p className="muted-xs">
            本模块与 M3 桌面悬浮小狗完全独立。未经管理员显式授权且解除隐私遮蔽前，严禁开启任何摄像头视觉识别；识别结果仅作日常姿态参考，不作医疗诊断。
          </p>
          {visionPolicy && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div>协议：{visionPolicy.protocol} · 保留天数：{visionPolicy.retentionDays} 天 · 授权：{visionPolicy.authorized ? '已授权' : '未授权'} · 隐私遮蔽：{visionPolicy.privacyMode ? '开启' : '关闭'}</div>
              {isAdmin && (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button type="button" className="btn-secondary" onClick={() => void handleToggleVisionAuth({ authorized: !visionPolicy.authorized, enabled: !visionPolicy.authorized })}>
                    {visionPolicy.authorized ? '撤回摄像头授权' : '管理员显式授权开启'}
                  </button>
                  <button type="button" className="btn-secondary" onClick={() => void handleToggleVisionAuth({ privacyMode: !visionPolicy.privacyMode })}>
                    {visionPolicy.privacyMode ? '临时解除隐私遮蔽' : '开启隐私遮蔽'}
                  </button>
                  <button type="button" className="btn-sm btn-accent" onClick={() => void handleTestPetVision()}>
                    运行姿态识别（受授权/隐私门禁保护）
                  </button>
                </div>
              )}
              {visionResult && <div className="notice-banner">{visionResult}</div>}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
