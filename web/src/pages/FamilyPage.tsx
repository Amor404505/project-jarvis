import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Bell,
  BookOpenCheck,
  Calendar,
  Camera,
  Check,
  Edit3,
  Heart,
  MessageCircleHeart,
  Plus,
  Puzzle,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  Users,
} from 'lucide-react'
import { api } from '../api'
import { EduPet3DCanvas, type EduPet3DHandle, type PetReactionMode } from '../components/pet/EduPet3DCanvas'
import type {
  AuthResponse,
  CameraVisionPolicyView,
  EduChatMessageView,
  EduExerciseView,
  EduKnowledgeCardView,
  EduMistakeView,
  EduProfileView,
  FamilyEventView,
  FamilyNotificationView,
  FamilyOverviewView,
  PluginView,
} from '../types'
import {
  canUninstallPlugin,
  mergePluginUpdate,
  parsePluginConfigJson,
  removePluginByKey,
  summarizePlugins,
} from '../utils/pluginState'

interface FamilyPageProps {
  userRole: string
  onAuthContextUpdated?: (auth: AuthResponse) => Promise<void> | void
}

export function FamilyPage({ userRole, onAuthContextUpdated }: FamilyPageProps) {
  const isAdmin = userRole.toUpperCase() === 'ADMIN'
  const isChild = userRole.toUpperCase() === 'CHILD'
  const [tab, setTab] = useState<'schedule' | 'education' | 'vision' | 'platform' | 'plugins'>('schedule')
  const [events, setEvents] = useState<FamilyEventView[]>([])
  const [notifications, setNotifications] = useState<FamilyNotificationView[]>([])
  const [profiles, setProfiles] = useState<EduProfileView[]>([])
  const [selectedProfileId, setSelectedProfileId] = useState<number | null>(null)
  const [exercises, setExercises] = useState<EduExerciseView[]>([])
  const [mistakes, setMistakes] = useState<EduMistakeView[]>([])
  const [visionPolicy, setVisionPolicy] = useState<CameraVisionPolicyView | null>(null)
  const [visionResult, setVisionResult] = useState<string | null>(null)

  const [familyOverview, setFamilyOverview] = useState<FamilyOverviewView | null>(null)
  const [newFamilyName, setNewFamilyName] = useState('')
  const [newDeploymentTier, setNewDeploymentTier] = useState('HOME_PRIVATE')
  const [inviteRole, setInviteRole] = useState('MEMBER')
  const [inviteHours, setInviteHours] = useState(72)
  const [generatedInviteCode, setGeneratedInviteCode] = useState<string | null>(null)
  const [joinInviteCode, setJoinInviteCode] = useState('')
  const [roleDraftMap, setRoleDraftMap] = useState<Record<number, string>>({})

  const [plugins, setPlugins] = useState<PluginView[]>([])
  const [editingPluginKey, setEditingPluginKey] = useState<string | null>(null)
  const [configDraft, setConfigDraft] = useState('{}')
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null)
  const [pluginKeyInput, setPluginKeyInput] = useState('')
  const [pluginNameInput, setPluginNameInput] = useState('')
  const [pluginCategoryInput, setPluginCategoryInput] = useState('EXTENSION')
  const [pluginDescInput, setPluginDescInput] = useState('')
  const [pluginPermsInput, setPluginPermsInput] = useState('')
  const [pluginToolsInput, setPluginToolsInput] = useState('')
  const [pluginConfigInput, setPluginConfigInput] = useState('{}')

  const [eventTitle, setEventTitle] = useState('')
  const [childName, setChildName] = useState('')
  const [ageYears, setAgeYears] = useState<number>(8)
  const [gradeLevel, setGradeLevel] = useState('三年级')
  const [semester, setSemester] = useState<'UPPER' | 'LOWER'>('UPPER')
  const [dailyLimitMinutes, setDailyLimitMinutes] = useState<number>(45)
  const [editingProfile, setEditingProfile] = useState(false)
  const [subject, setSubject] = useState('MATH')
  const [cardSubjectFilter, setCardSubjectFilter] = useState('ALL')
  const [knowledgeCards, setKnowledgeCards] = useState<EduKnowledgeCardView[]>([])
  const [cardFeedbackMap, setCardFeedbackMap] = useState<Record<string, { ok: boolean; text: string }>>({})
  const [qaMessages, setQaMessages] = useState<EduChatMessageView[]>([])
  const [qaInput, setQaInput] = useState('')
  const [qaBusy, setQaBusy] = useState(false)
  const [petSpeech, setPetSpeech] = useState<string>('汪汪！选一个学习档案，我们来做游戏、学知识吧！')
  const [petPulse, setPetPulse] = useState<{ seq: number; mode: PetReactionMode } | null>(null)
  const petRef = useRef<EduPet3DHandle | null>(null)
  const [answerMap, setAnswerMap] = useState<Record<number, string>>({})
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const loadBase = useCallback(async () => {
    try {
      const [evs, notifs, profs, vp, fam, plugs] = await Promise.all([
        api.familyEvents(),
        api.familyNotifications(),
        api.eduProfiles(),
        api.petVisionPolicy('living_cam').catch(() => null),
        api.currentFamily().catch(() => null),
        api.plugins().catch(() => [] as PluginView[]),
      ])
      setEvents(evs)
      setNotifications(notifs)
      setProfiles(profs)
      if (vp) setVisionPolicy(vp)
      if (fam) {
        setFamilyOverview(fam)
        setRoleDraftMap(Object.fromEntries(fam.members.map((m) => [m.userId, m.role])))
      }
      setPlugins(plugs)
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

  const loadProfileLearningData = useCallback(async (profileId: number, subjFilter?: string) => {
    const [exs, mks, cards, qas] = await Promise.all([
      api.eduExercises(profileId),
      api.eduMistakes(profileId),
      api.eduKnowledgeCards(profileId, subjFilter ?? cardSubjectFilter).catch(() => [] as EduKnowledgeCardView[]),
      api.eduQaHistory(profileId).catch(() => [] as EduChatMessageView[]),
    ])
    setExercises(exs)
    setMistakes(mks)
    setKnowledgeCards(cards)
    setQaMessages(qas)
  }, [cardSubjectFilter])

  useEffect(() => {
    if (!selectedProfileId) return
    void loadProfileLearningData(selectedProfileId).catch(() => {})
  }, [selectedProfileId, loadProfileLearningData])

  const activeProfile = profiles.find((p) => p.id === selectedProfileId) ?? null

  function triggerPetPulse(mode: PetReactionMode, speechText?: string) {
    setPetPulse((prev) => ({ seq: (prev?.seq ?? 0) + 1, mode }))
    if (speechText) setPetSpeech(speechText)
  }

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
    if (!childName.trim()) {
      setError('请输入孩子姓名或昵称')
      return
    }
    try {
      const p = await api.createEduProfile({
        childName: childName.trim(),
        ageYears,
        gradeLevel,
        semester,
        dailyLimitMinutes,
      })
      setChildName('')
      setSelectedProfileId(p.id)
      setEditingProfile(false)
      setNotice(`已创建 ${p.childName}（${p.ageYears}岁 · ${p.gradeLevel}${p.semester === 'LOWER' ? '下半学期' : '上半学期'}）学习档案`)
      triggerPetPulse('HAPPY', `汪！欢迎${p.childName}来到伴学乐园！`)
      await loadBase()
    } catch (e) {
      setError(e instanceof Error ? e.message : '创建学习档案失败')
    }
  }

  function startEditActiveProfile() {
    if (!activeProfile) return
    setChildName(activeProfile.childName)
    setAgeYears(activeProfile.ageYears)
    setGradeLevel(activeProfile.gradeLevel)
    setSemester(activeProfile.semester === 'LOWER' ? 'LOWER' : 'UPPER')
    setDailyLimitMinutes(activeProfile.dailyLimitMinutes)
    setEditingProfile(true)
  }

  async function handleSaveEditedProfile() {
    if (!activeProfile || !childName.trim()) return
    try {
      const updated = await api.updateEduProfile(activeProfile.id, {
        childName: childName.trim(),
        ageYears,
        gradeLevel,
        semester,
        dailyLimitMinutes,
      })
      setProfiles((prev) => prev.map((item) => (item.id === updated.id ? updated : item)))
      setEditingProfile(false)
      setChildName('')
      setNotice(`已更新 ${updated.childName} 的年级与学期设置`)
      await loadProfileLearningData(updated.id)
    } catch (e) {
      setError(e instanceof Error ? e.message : '更新学习档案失败')
    }
  }

  async function handleAnswerKnowledgeCard(card: EduKnowledgeCardView, option: string) {
    if (!selectedProfileId) return
    try {
      const res = await api.checkEduKnowledgeCard({
        profileId: selectedProfileId,
        cardKey: card.cardKey,
        answer: option,
      })
      setCardFeedbackMap((prev) => ({
        ...prev,
        [card.cardKey]: { ok: res.correct, text: res.feedback },
      }))
      setProfiles((prev) =>
        prev.map((p) => (p.id === selectedProfileId ? { ...p, petStars: res.petStars } : p)),
      )
      triggerPetPulse(
        res.correct ? 'CELEBRATE' : 'ENCOURAGE',
        res.correct ? `好棒！答对得 +${res.starsEarned} 颗星星！` : '没关系，再仔细看看小提示哦～',
      )
    } catch (e) {
      setError(e instanceof Error ? e.message : '校验答题失败')
    }
  }

  async function handleCompleteFunTry(card: EduKnowledgeCardView) {
    if (!selectedProfileId) return
    try {
      const res = await api.checkEduKnowledgeCard({
        profileId: selectedProfileId,
        cardKey: card.cardKey,
        completedTry: true,
      })
      setCardFeedbackMap((prev) => ({
        ...prev,
        [card.cardKey]: { ok: true, text: res.feedback },
      }))
      setProfiles((prev) =>
        prev.map((p) => (p.id === selectedProfileId ? { ...p, petStars: res.petStars } : p)),
      )
      triggerPetPulse('HAPPY', res.feedback)
    } catch (e) {
      setError(e instanceof Error ? e.message : '记录小尝试失败')
    }
  }

  async function handlePetInteract(action: 'THROW_BALL' | 'PET_HEAD' | 'FEED_TREAT' | 'TRICK_JUMP') {
    if (!selectedProfileId) {
      if (action === 'THROW_BALL') petRef.current?.throwBall()
      else if (action === 'PET_HEAD') petRef.current?.petHead()
      else if (action === 'TRICK_JUMP') petRef.current?.trickJump()
      setPetSpeech('先创建一个孩子档案，就能一边玩球一边攒星星喂零食啦！')
      return
    }
    try {
      const res = await api.eduPetInteract(selectedProfileId, action)
      setProfiles((prev) =>
        prev.map((p) => (p.id === selectedProfileId ? { ...p, petStars: res.petStars } : p)),
      )
      const modeMap: Record<string, PetReactionMode> = {
        CHASE_BALL: 'CHASE_BALL',
        EAT_TREAT: 'EAT_TREAT',
        SIT_LISTEN: 'SIT_LISTEN',
        HAPPY: 'HAPPY',
      }
      triggerPetPulse(modeMap[res.petReaction] ?? 'HAPPY', res.speech)
    } catch (e) {
      setError(e instanceof Error ? e.message : '宠物互动失败')
    }
  }

  async function handleAskChildQa(questionText?: string) {
    const q = (questionText ?? qaInput).trim()
    if (!q || !selectedProfileId || qaBusy) return
    setQaBusy(true)
    if (!questionText) setQaInput('')
    petRef.current?.setListening(true)
    setPetSpeech('竖起耳朵认真听小主人提问中...')
    try {
      const res = await api.askEduQa(selectedProfileId, q)
      setQaMessages((prev) => [...prev, res.userMessage, res.assistantMessage])
      setProfiles((prev) =>
        prev.map((p) =>
          p.id === selectedProfileId
            ? { ...p, usedTodayMinutes: res.usedTodayMinutes, dailyLimitMinutes: res.dailyLimitMinutes }
            : p,
        ),
      )
      triggerPetPulse('HAPPY', '小汪老师回答好啦，快看看是不是解开了你的好奇心？')
      setError(null)
    } catch (e) {
      petRef.current?.setListening(false)
      setError(e instanceof Error ? e.message : '儿童问答请求失败')
    } finally {
      setQaBusy(false)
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

  async function handleCreateFamily() {
    if (!newFamilyName.trim()) return
    try {
      const res = await api.createFamily({
        familyName: newFamilyName.trim(),
        deploymentTier: newDeploymentTier,
      })
      setNewFamilyName('')
      setFamilyOverview(res.family)
      setRoleDraftMap(Object.fromEntries(res.family.members.map((m) => [m.userId, m.role])))
      await onAuthContextUpdated?.(res.auth)
      setNotice(`已创建隔离家庭「${res.family.familyName}」（ID: ${res.family.familyId}）并切换当前上下文`)
      await loadBase()
    } catch (e) {
      setError(e instanceof Error ? e.message : '创建隔离家庭失败')
    }
  }

  async function handleGenerateInvite() {
    try {
      const inv = await api.createFamilyInvite({ targetRole: inviteRole, ttlHours: inviteHours })
      setGeneratedInviteCode(inv.inviteCode)
      setNotice(`已生成单次邀请码 ${inv.inviteCode}（角色：${inv.targetRole}）`)
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : '生成邀请码失败')
    }
  }

  async function handleJoinFamily() {
    if (!joinInviteCode.trim()) return
    try {
      const res = await api.joinFamily(joinInviteCode.trim())
      setJoinInviteCode('')
      setFamilyOverview(res.family)
      setRoleDraftMap(Object.fromEntries(res.family.members.map((m) => [m.userId, m.role])))
      await onAuthContextUpdated?.(res.auth)
      setNotice(`已加入家庭「${res.family.familyName}」（角色：${res.auth.user.role}）`)
      await loadBase()
    } catch (e) {
      setError(e instanceof Error ? e.message : '通过邀请码加入家庭失败')
    }
  }

  async function handleUpdateMemberRole(userId: number) {
    const role = roleDraftMap[userId]
    if (!role) return
    try {
      const updated = await api.updateFamilyMemberRole(userId, role)
      setFamilyOverview(updated)
      setRoleDraftMap(Object.fromEntries(updated.members.map((m) => [m.userId, m.role])))
      setNotice('同家庭成员权限已更新')
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : '调整成员权限失败')
    }
  }

  async function handleTogglePlugin(plugin: PluginView) {
    try {
      const updated = await api.togglePlugin(plugin.pluginKey, !plugin.enabled)
      setPlugins((prev) => mergePluginUpdate(prev, updated))
      const authoritative = await api.plugins()
      setPlugins(authoritative)
      setNotice(`插件「${updated.displayName}」已${updated.enabled ? '启用' : '停用'}`)
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : '切换插件状态失败')
    }
  }

  async function handleSavePluginConfig(pluginKey: string) {
    const parsed = parsePluginConfigJson(configDraft)
    if (!parsed.ok) {
      setError(parsed.error)
      return
    }
    try {
      const updated = await api.updatePluginConfig(pluginKey, parsed.value)
      setPlugins((prev) => mergePluginUpdate(prev, updated))
      const authoritative = await api.plugins()
      setPlugins(authoritative)
      setEditingPluginKey(null)
      setNotice(`插件「${updated.displayName}」配置已更新并与服务端同步`)
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : '保存插件配置失败')
    }
  }

  async function handleRegisterPlugin() {
    if (!pluginKeyInput.trim() || !pluginNameInput.trim()) {
      setError('请填写插件标识（pluginKey）与显示名称')
      return
    }
    const parsed = parsePluginConfigJson(pluginConfigInput)
    if (!parsed.ok) {
      setError(parsed.error)
      return
    }
    const splitCsv = (raw: string) =>
      raw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    try {
      const created = await api.registerPlugin({
        pluginKey: pluginKeyInput.trim(),
        displayName: pluginNameInput.trim(),
        category: pluginCategoryInput.trim() || 'EXTENSION',
        description: pluginDescInput.trim(),
        permissions: splitCsv(pluginPermsInput),
        tools: splitCsv(pluginToolsInput),
        config: parsed.value,
      })
      setPlugins((prev) => mergePluginUpdate(prev, created))
      const authoritative = await api.plugins()
      setPlugins(authoritative)
      setPluginKeyInput('')
      setPluginNameInput('')
      setPluginDescInput('')
      setPluginPermsInput('')
      setPluginToolsInput('')
      setPluginConfigInput('{}')
      setNotice(`自定义扩展插件「${created.displayName}」已注册并启用`)
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : '注册扩展插件失败')
    }
  }

  async function handleConfirmUninstallPlugin(plugin: PluginView) {
    if (!canUninstallPlugin(plugin, isAdmin)) {
      setError('内置核心模块或非管理员权限禁止卸载')
      setConfirmDeleteKey(null)
      return
    }
    try {
      await api.uninstallPlugin(plugin.pluginKey)
      setPlugins((prev) => removePluginByKey(prev, plugin.pluginKey))
      const authoritative = await api.plugins()
      setPlugins(authoritative)
      setConfirmDeleteKey(null)
      setNotice(`扩展插件「${plugin.displayName}」已卸载`)
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : '卸载插件失败')
    }
  }

  const pluginSummary = summarizePlugins(plugins)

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
          <button type="button" className={tab === 'platform' ? 'active' : ''} onClick={() => setTab('platform')}>
            <Users size={14} /> 多家庭与成员
          </button>
          <button type="button" className={tab === 'plugins' ? 'active' : ''} onClick={() => setTab('plugins')}>
            <Puzzle size={14} /> 插件注册中心
          </button>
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
        <div className="edu-workspace">
          {/* 顶部：档案配置与孩子信息编辑 */}
          <div className="sh-panel-card edu-profile-bar">
            <div className="card-row" style={{ marginBottom: 10, flexWrap: 'wrap', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <BookOpenCheck size={17} color="#38bdf8" />
                <strong style={{ fontSize: 15 }}>
                  {editingProfile ? '修改孩子档案设置' : '儿童伴学档案与学期设置'}
                </strong>
                {activeProfile && (
                  <span className="badge badge-success" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <Star size={12} /> 伴学星星：{activeProfile.petStars ?? 0} 颗
                  </span>
                )}
              </div>
              {activeProfile && !editingProfile && (
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <select value={selectedProfileId ?? ''} onChange={(e) => setSelectedProfileId(Number(e.target.value))}>
                    {profiles.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.childName} · {p.ageYears}岁 · {p.gradeLevel}{p.semester === 'LOWER' ? '下半学期' : '上半学期'}（已学 {p.usedTodayMinutes}/{p.dailyLimitMinutes} 分钟）
                      </option>
                    ))}
                  </select>
                  <button type="button" className="btn-xs" onClick={startEditActiveProfile}>
                    <Edit3 size={12} /> 修改年级/学期
                  </button>
                </div>
              )}
            </div>

            <div className="edu-profile-form">
              <input
                value={childName}
                onChange={(e) => setChildName(e.target.value)}
                placeholder="孩子姓名/昵称..."
                style={{ minWidth: 130 }}
              />
              <label className="scene-inline-field">
                <span className="muted-xs">年龄</span>
                <input
                  type="number"
                  min={4}
                  max={18}
                  value={ageYears}
                  onChange={(e) => setAgeYears(Math.max(4, Math.min(18, Number(e.target.value) || 8)))}
                  style={{ width: 64 }}
                />
                <span className="muted-xs">岁</span>
              </label>
              <select value={gradeLevel} onChange={(e) => setGradeLevel(e.target.value)}>
                {[
                  '幼儿园小班',
                  '幼儿园中班',
                  '幼儿园大班',
                  '一年级',
                  '二年级',
                  '三年级',
                  '四年级',
                  '五年级',
                  '六年级',
                  '初一',
                  '初二',
                  '初三',
                ].map((g) => (
                  <option key={g} value={g}>{g}</option>
                ))}
              </select>
              <select value={semester} onChange={(e) => setSemester(e.target.value === 'LOWER' ? 'LOWER' : 'UPPER')}>
                <option value="UPPER">上半学期</option>
                <option value="LOWER">下半学期</option>
              </select>
              <label className="scene-inline-field">
                <span className="muted-xs">每日限时</span>
                <input
                  type="number"
                  min={10}
                  max={180}
                  value={dailyLimitMinutes}
                  onChange={(e) => setDailyLimitMinutes(Math.max(10, Math.min(180, Number(e.target.value) || 45)))}
                  style={{ width: 66 }}
                />
                <span className="muted-xs">分钟</span>
              </label>
              {editingProfile ? (
                <>
                  <button type="button" className="btn-sm btn-accent" onClick={() => void handleSaveEditedProfile()}>
                    保存修改
                  </button>
                  <button
                    type="button"
                    className="btn-sm"
                    onClick={() => {
                      setEditingProfile(false)
                      setChildName('')
                    }}
                  >
                    取消
                  </button>
                </>
              ) : (
                <button type="button" className="btn-sm btn-accent" onClick={() => void handleCreateProfile()}>
                  <Plus size={14} /> 创建档案
                </button>
              )}
            </div>
          </div>

          <div className="edu-main-columns">
            {/* 左列：分年级上下学期知识点 + 小尝试 + 练习错题 */}
            <div className="edu-left-col">
              <div className="sh-panel-card">
                <div className="card-row" style={{ marginBottom: 10, flexWrap: 'wrap', gap: 8 }}>
                  <div>
                    <h3 style={{ margin: 0, fontSize: 15 }}>
                      <Sparkles size={15} style={{ marginRight: 6 }} />
                      {activeProfile
                        ? `${activeProfile.gradeLevel}${activeProfile.semester === 'LOWER' ? '下半学期' : '上半学期'} · 知识点与趣味小尝试`
                        : '分龄知识点与趣味小尝试'}
                    </h3>
                    <div className="muted-xs" style={{ marginTop: 2 }}>
                      学完要点、动手试一试或答对小挑战，就能奖励 3D 小狗和星星哦
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                    {[
                      ['ALL', '全部'],
                      ['MATH', '数学'],
                      ['CHINESE', '语文'],
                      ['ENGLISH', '英语'],
                      ['SCIENCE', '科学'],
                      ['LIFE', '生活'],
                    ].map(([code, label]) => (
                      <button
                        key={code}
                        type="button"
                        className={`btn-xs ${cardSubjectFilter === code ? 'btn-accent' : ''}`}
                        onClick={() => setCardSubjectFilter(code)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {!activeProfile ? (
                  <div className="muted-xs" style={{ padding: '14px 0' }}>
                    请先在上方输入孩子姓名、年龄、年级与上下学期并点击「创建档案」，系统将自动匹配对应学期的知识点和趣味小尝试。
                  </div>
                ) : knowledgeCards.length === 0 ? (
                  <div className="muted-xs" style={{ padding: '14px 0' }}>
                    当前学科筛选下暂无卡片，试试切换「全部」查看本学期全部知识点。
                  </div>
                ) : (
                  <div className="edu-cards-list">
                    {knowledgeCards.map((card) => {
                      const fb = cardFeedbackMap[card.cardKey]
                      return (
                        <div key={card.cardKey} className="edu-knowledge-card">
                          <div className="card-row" style={{ marginBottom: 6 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                              <span className="badge badge-virtual">{card.subjectLabel}</span>
                              <strong>{card.title}</strong>
                            </div>
                            <span className="badge">+{card.starReward} ⭐</span>
                          </div>
                          <p className="muted-xs" style={{ margin: '0 0 8px', lineHeight: 1.5 }}>{card.summary}</p>
                          <ul className="edu-points-list">
                            {card.keyPoints.map((pt, i) => (
                              <li key={i}>{pt}</li>
                            ))}
                          </ul>

                          <div className="edu-fun-try-box">
                            <div className="card-row" style={{ marginBottom: 6 }}>
                              <strong style={{ fontSize: 13 }}>{card.funTryTitle}</strong>
                              <button
                                type="button"
                                className="btn-xs btn-accent"
                                onClick={() => void handleCompleteFunTry(card)}
                              >
                                我试过啦 (+1⭐)
                              </button>
                            </div>
                            <ol className="edu-try-steps">
                              {card.funTrySteps.map((st, i) => (
                                <li key={i}>{st}</li>
                              ))}
                            </ol>
                          </div>

                          <div className="edu-quiz-box">
                            <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
                              互动小挑战：{card.quizQuestion}
                            </div>
                            <div className="edu-quiz-options">
                              {card.quizOptions.map((opt) => (
                                <button
                                  key={opt}
                                  type="button"
                                  className="btn-xs"
                                  onClick={() => void handleAnswerKnowledgeCard(card, opt)}
                                >
                                  {opt}
                                </button>
                              ))}
                            </div>
                            {fb && (
                              <div className={`edu-quiz-feedback ${fb.ok ? 'ok' : 'hint'}`}>
                                {fb.text}
                              </div>
                            )}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>

              <div className="sh-energy-grid" style={{ marginTop: 12 }}>
                <div className="sh-panel-card">
                  <div className="card-row" style={{ marginBottom: 10, flexWrap: 'wrap', gap: 6 }}>
                    <h3 style={{ margin: 0, fontSize: 15 }}>引导练习出题</h3>
                    {activeProfile && (
                      <div style={{ display: 'flex', gap: 6 }}>
                        <select value={subject} onChange={(e) => setSubject(e.target.value)}>
                          <option value="MATH">数学</option>
                          <option value="CHINESE">语文</option>
                          <option value="ENGLISH">英语</option>
                        </select>
                        <button type="button" className="btn-xs btn-accent" onClick={() => void handleGenerateExercise()}>
                          出一道题
                        </button>
                      </div>
                    )}
                  </div>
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
                    {exercises.length === 0 && <div className="muted-xs">暂无练习题，可点击右上角出题。</div>}
                  </div>
                </div>

                <div className="sh-panel-card">
                  <h3 style={{ marginTop: 0, fontSize: 15 }}>错题本回顾 ({mistakes.length})</h3>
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
                    {mistakes.length === 0 && <div className="muted-xs">太棒了，当前没有待攻克的错题。</div>}
                  </div>
                </div>
              </div>
            </div>

            {/* 右列：3D 互动小狗乐园 + 儿童专属 AI 问答框 */}
            <div className="edu-right-col">
              <div className="sh-panel-card edu-pet-stage">
                <div className="card-row" style={{ marginBottom: 8 }}>
                  <strong style={{ fontSize: 15 }}>3D 伴学小狗趣味互动乐园</strong>
                  <span className="badge badge-virtual">⭐ {activeProfile?.petStars ?? 0}</span>
                </div>
                <EduPet3DCanvas
                  ref={petRef}
                  speech={petSpeech}
                  reactionPulse={petPulse}
                  onPuppyClicked={() => {
                    setPetSpeech('呼噜噜～好喜欢被摸头呀，我们继续加油学习吧！')
                  }}
                  onBallThrown={() => {
                    setPetSpeech('汪汪！球飞出去啦，看我把它叼回来！')
                  }}
                />
                <div className="edu-pet-actions">
                  <button type="button" className="btn-sm btn-accent" onClick={() => void handlePetInteract('THROW_BALL')}>
                    扔球玩
                  </button>
                  <button type="button" className="btn-sm" onClick={() => void handlePetInteract('PET_HEAD')}>
                    <Heart size={13} /> 摸摸头
                  </button>
                  <button type="button" className="btn-sm" onClick={() => void handlePetInteract('FEED_TREAT')}>
                    喂零食 (1⭐)
                  </button>
                  <button type="button" className="btn-sm" onClick={() => void handlePetInteract('TRICK_JUMP')}>
                    跳一跳
                  </button>
                </div>
              </div>

              <div className="sh-panel-card edu-chat-box">
                <div className="card-row" style={{ marginBottom: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <MessageCircleHeart size={16} color="#38bdf8" />
                    <strong style={{ fontSize: 15 }}>儿童专属好奇问答室</strong>
                  </div>
                  <span className="badge badge-success">儿童安全过滤已开启</span>
                </div>
                <div className="muted-xs" style={{ marginBottom: 8 }}>
                  {activeProfile
                    ? `小汪老师会根据 ${activeProfile.childName}（${activeProfile.ageYears}岁 · ${activeProfile.gradeLevel}${activeProfile.semester === 'LOWER' ? '下半学期' : '上半学期'}）的认知水平用生动比喻启发回答`
                    : '请先创建或选择儿童档案后开始专属问答'}
                </div>

                <div className="edu-qa-pills">
                  {[
                    '为什么天空是蓝色的？',
                    '用生活中的例子讲讲今天数学怎么用',
                    '考我一个适合本学期的英语小句子',
                  ].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      className="btn-xs"
                      disabled={!activeProfile || qaBusy}
                      onClick={() => void handleAskChildQa(preset)}
                    >
                      {preset}
                    </button>
                  ))}
                </div>

                <div className="edu-qa-history">
                  {qaMessages.length === 0 ? (
                    <div className="muted-xs" style={{ textAlign: 'center', padding: '18px 8px' }}>
                      还没有提问记录哦～快问问“小汪老师”一个你好奇的问题吧！
                    </div>
                  ) : (
                    qaMessages.map((msg) => (
                      <div key={msg.id} className={`edu-qa-msg ${msg.role === 'user' ? 'user' : 'assistant'}`}>
                        <div className="edu-qa-role">
                          {msg.role === 'user' ? activeProfile?.childName || '小朋友' : '小汪老师'}
                        </div>
                        <div className="edu-qa-text">{msg.content}</div>
                      </div>
                    ))
                  )}
                </div>

                <div className="edu-qa-input-row">
                  <input
                    value={qaInput}
                    disabled={!activeProfile || qaBusy}
                    onFocus={() => petRef.current?.setListening(true)}
                    onBlur={() => { if (!qaBusy) petRef.current?.setListening(false) }}
                    onChange={(e) => setQaInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault()
                        void handleAskChildQa()
                      }
                    }}
                    placeholder={activeProfile ? '输入你的问题（如：星星为什么会眨眼？）' : '请先创建档案'}
                  />
                  <button
                    type="button"
                    className="btn-sm btn-accent"
                    disabled={!activeProfile || qaBusy || !qaInput.trim()}
                    onClick={() => void handleAskChildQa()}
                  >
                    <Send size={13} /> {qaBusy ? '思考中' : '提问'}
                  </button>
                </div>
              </div>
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

      {tab === 'platform' && (
        <div className="sh-energy-grid">
          <div className="sh-panel-card">
            <h3 style={{ marginTop: 0, fontSize: 15 }}>
              <Users size={15} style={{ marginRight: 6 }} />
              当前隔离家庭空间与成员权限
            </h3>
            {familyOverview ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div className="muted-xs">
                  家庭 ID：<strong>#{familyOverview.familyId}</strong> · 名称：<strong>{familyOverview.familyName}</strong> · 部署等级：
                  <span className="badge" style={{ marginLeft: 4 }}>{familyOverview.deploymentTier}</span>
                </div>
                <div className="sh-log-list">
                  {familyOverview.members.map((m) => (
                    <div key={m.userId} className="card-row sh-log-row">
                      <div>
                        <strong>{m.displayName}</strong> <span className="muted-xs">(@{m.username})</span>
                      </div>
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                        {isAdmin ? (
                          <>
                            <select
                              value={roleDraftMap[m.userId] ?? m.role}
                              onChange={(e) => setRoleDraftMap((prev) => ({ ...prev, [m.userId]: e.target.value }))}
                            >
                              <option value="ADMIN">ADMIN</option>
                              <option value="MEMBER">MEMBER</option>
                              <option value="CHILD">CHILD</option>
                            </select>
                            <button type="button" className="btn-xs" onClick={() => void handleUpdateMemberRole(m.userId)}>
                              保存权限
                            </button>
                          </>
                        ) : (
                          <span className="badge">{m.role}</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="muted-xs">暂未获取到家庭详情</div>
            )}
          </div>

          <div className="sh-panel-card">
            <h3 style={{ marginTop: 0, fontSize: 15 }}>多家庭创建与单次邀请码机制</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {isAdmin && (
                <div className="card-item" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <strong>生成单次家庭邀请码（仅管理员）</strong>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <select value={inviteRole} onChange={(e) => setInviteRole(e.target.value)}>
                      <option value="MEMBER">MEMBER（成人成员）</option>
                      <option value="CHILD">CHILD（儿童沙盒）</option>
                    </select>
                    <input
                      type="number"
                      min={1}
                      max={720}
                      value={inviteHours}
                      onChange={(e) => setInviteHours(Number(e.target.value) || 72)}
                      style={{ width: 90 }}
                    />
                    <button type="button" className="btn-sm btn-accent" onClick={() => void handleGenerateInvite()}>
                      生成邀请码
                    </button>
                  </div>
                  {generatedInviteCode && (
                    <div className="notice-banner">
                      单次邀请码：<strong>{generatedInviteCode}</strong>（使用一次或过期后立即失效）
                    </div>
                  )}
                </div>
              )}

              <div className="card-item" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <strong>创建新的独立隔离家庭</strong>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <input
                    value={newFamilyName}
                    onChange={(e) => setNewFamilyName(e.target.value)}
                    placeholder="新家庭名称（如：父母家）..."
                  />
                  <select value={newDeploymentTier} onChange={(e) => setNewDeploymentTier(e.target.value)}>
                    <option value="HOME_PRIVATE">HOME_PRIVATE</option>
                    <option value="MULTI_HOME_LAN">MULTI_HOME_LAN</option>
                    <option value="CLOUD_READY">CLOUD_READY</option>
                  </select>
                  <button type="button" className="btn-secondary" onClick={() => void handleCreateFamily()}>
                    创建并切换
                  </button>
                </div>
              </div>

              <div className="card-item" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <strong>凭单次邀请码加入其他家庭</strong>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <input
                    value={joinInviteCode}
                    onChange={(e) => setJoinInviteCode(e.target.value)}
                    placeholder="输入邀请码（如 JRV-...）"
                  />
                  <button type="button" className="btn-secondary" onClick={() => void handleJoinFamily()}>
                    加入家庭
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'plugins' && (
        <div className="sh-energy-grid">
          <div className="sh-panel-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
              <h3 style={{ margin: 0, fontSize: 15 }}>
                <Puzzle size={15} style={{ marginRight: 6 }} />
                模块化插件注册中心
              </h3>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <span className="badge">总计 {pluginSummary.total}</span>
                <span className="badge badge-success">已启用 {pluginSummary.enabled}</span>
                <span className="badge">已停用 {pluginSummary.disabled}</span>
                <span className="badge">内置 {pluginSummary.builtin} / 扩展 {pluginSummary.custom}</span>
              </div>
            </div>
            <div className="sh-log-list">
              {plugins.map((plug) => {
                const isEditing = editingPluginKey === plug.pluginKey
                const isConfirmingDelete = confirmDeleteKey === plug.pluginKey
                return (
                  <div key={plug.pluginKey} className="card-item" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <div>
                        <strong>{plug.displayName}</strong>{' '}
                        <span className="muted-xs">({plug.pluginKey} · v{plug.version} · {plug.category})</span>
                      </div>
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                        <span className={`badge ${plug.enabled ? 'badge-success' : ''}`}>
                          {plug.enabled ? '已启用' : '已停用'}
                        </span>
                        <span className="badge">{plug.builtin ? '内置核心' : '扩展插件'}</span>
                      </div>
                    </div>
                    <div className="muted-xs">{plug.description || '无描述'}</div>
                    <div className="muted-xs">
                      权限：{plug.permissions.length > 0 ? plug.permissions.join(', ') : '无'} · 工具：{plug.tools.length > 0 ? plug.tools.join(', ') : '无'}
                    </div>
                    <div className="muted-xs">当前配置：{JSON.stringify(plug.config)}</div>

                    {isAdmin && (
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                        <button type="button" className="btn-xs" onClick={() => void handleTogglePlugin(plug)}>
                          {plug.enabled ? '停用' : '启用'}
                        </button>
                        <button
                          type="button"
                          className="btn-xs"
                          onClick={() => {
                            if (isEditing) {
                              setEditingPluginKey(null)
                            } else {
                              setEditingPluginKey(plug.pluginKey)
                              setConfigDraft(JSON.stringify(plug.config, null, 2))
                            }
                          }}
                        >
                          {isEditing ? '收起配置' : '编辑配置'}
                        </button>
                        {plug.builtin ? (
                          <button type="button" className="btn-xs" disabled title="内置核心模块受防误删除保护，仅支持停用">
                            <ShieldAlert size={12} /> 内置保护（不可卸载）
                          </button>
                        ) : isConfirmingDelete ? (
                          <>
                            <button type="button" className="btn-xs btn-accent" onClick={() => void handleConfirmUninstallPlugin(plug)}>
                              确认卸载
                            </button>
                            <button type="button" className="btn-xs" onClick={() => setConfirmDeleteKey(null)}>
                              取消
                            </button>
                          </>
                        ) : (
                          <button type="button" className="btn-xs" onClick={() => setConfirmDeleteKey(plug.pluginKey)}>
                            <Trash2 size={12} /> 卸载
                          </button>
                        )}
                      </div>
                    )}

                    {isAdmin && isEditing && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 6 }}>
                        <textarea
                          rows={3}
                          value={configDraft}
                          onChange={(e) => setConfigDraft(e.target.value)}
                          placeholder='{"city":"Beijing"}'
                        />
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button type="button" className="btn-xs btn-accent" onClick={() => void handleSavePluginConfig(plug.pluginKey)}>
                            保存配置
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>

          <div className="sh-panel-card">
            <h3 style={{ marginTop: 0, fontSize: 15 }}>注册自定义扩展插件</h3>
            {isAdmin ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <input
                  value={pluginKeyInput}
                  onChange={(e) => setPluginKeyInput(e.target.value)}
                  placeholder="pluginKey（小写字母/数字/-/_，如 home-weather）"
                />
                <input
                  value={pluginNameInput}
                  onChange={(e) => setPluginNameInput(e.target.value)}
                  placeholder="插件显示名称（如 家庭气象站）"
                />
                <input
                  value={pluginCategoryInput}
                  onChange={(e) => setPluginCategoryInput(e.target.value)}
                  placeholder="分类（如 SENSOR / EXTENSION）"
                />
                <input
                  value={pluginDescInput}
                  onChange={(e) => setPluginDescInput(e.target.value)}
                  placeholder="功能描述"
                />
                <input
                  value={pluginPermsInput}
                  onChange={(e) => setPluginPermsInput(e.target.value)}
                  placeholder="权限声明（逗号分隔，如 WEATHER_READ）"
                />
                <input
                  value={pluginToolsInput}
                  onChange={(e) => setPluginToolsInput(e.target.value)}
                  placeholder="工具列表（逗号分隔，如 get_weather）"
                />
                <textarea
                  rows={3}
                  value={pluginConfigInput}
                  onChange={(e) => setPluginConfigInput(e.target.value)}
                  placeholder='初始配置 JSON，如 {"city":"Xi&#39;an"}'
                />
                <button type="button" className="btn-primary" onClick={() => void handleRegisterPlugin()}>
                  <Plus size={14} /> 注册扩展插件
                </button>
              </div>
            ) : (
              <div className="muted-xs">当前账号角色为 {userRole}，仅家庭管理员（ADMIN）可执行插件注册、启停、配置修改或卸载。</div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
