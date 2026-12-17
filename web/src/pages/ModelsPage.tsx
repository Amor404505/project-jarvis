import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Activity,
  BarChart3,
  CheckCircle2,
  Cpu,
  Edit3,
  GitBranch,
  KeyRound,
  Plus,
  Power,
  RefreshCw,
  ShieldCheck,
  Star,
  Trash2,
  X,
  XCircle,
} from 'lucide-react'
import { api } from '../api'
import { ConfirmDialog } from '../components/ConfirmDialog'
import type {
  ModelProviderCreateRequest,
  ModelProviderUpdateRequest,
  ModelProviderView,
  ModelRoutingOverview,
  ModelRoutingPolicyView,
  ModelTestResultView,
  ModelUsageOverview,
  ProviderInfo,
} from '../types'

interface ModelsPageProps {
  providers: ModelProviderView[]
  envProviders: ProviderInfo[]
  userRole?: string
  onProvidersChanged: () => Promise<void>
}

type ActiveTab = 'providers' | 'routing' | 'usage'

interface ProviderFormState {
  providerCode: string
  displayName: string
  baseUrl: string
  modelName: string
  apiKey: string
  clearApiKey: boolean
  temperature: string
  maxTokens: string
  supportsStreaming: boolean
  supportsTools: boolean
  supportsVision: boolean
  supportsJson: boolean
  priority: string
  enabled: boolean
  isDefault: boolean
  systemLevel: boolean
}

interface RoutingDraft {
  primaryProviderId: number | null
  fallbackProviderId: number | null
  requireTools: boolean
  maxRetries: number
  enabled: boolean
}

const PROVIDER_PRESETS: Array<{
  code: string
  label: string
  baseUrl: string
  modelName: string
}> = [
  {
    code: 'deepseek',
    label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    modelName: 'deepseek-chat',
  },
  {
    code: 'openai',
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    modelName: 'gpt-4o-mini',
  },
  {
    code: 'ollama',
    label: 'Ollama (本地)',
    baseUrl: 'http://localhost:11434/v1',
    modelName: 'qwen2.5:7b',
  },
]

const EMPTY_FORM: ProviderFormState = {
  providerCode: 'deepseek',
  displayName: '',
  baseUrl: 'https://api.deepseek.com/v1',
  modelName: 'deepseek-chat',
  apiKey: '',
  clearApiKey: false,
  temperature: '0.7',
  maxTokens: '',
  supportsStreaming: true,
  supportsTools: true,
  supportsVision: false,
  supportsJson: true,
  priority: '100',
  enabled: true,
  isDefault: false,
  systemLevel: false,
}

interface ModelPriceConfig {
  inputPer1M: number
  outputPer1M: number
}

const PRICING_STORAGE_KEY = 'jarvis_model_pricing_v1'

const DEFAULT_MODEL_PRICING: Record<string, ModelPriceConfig> = {
  'deepseek-chat': { inputPer1M: 2.0, outputPer1M: 8.0 },
  'deepseek-reasoner': { inputPer1M: 4.0, outputPer1M: 16.0 },
  'gpt-4o-mini': { inputPer1M: 1.1, outputPer1M: 4.4 },
  'gpt-4o': { inputPer1M: 18.0, outputPer1M: 72.0 },
}

function loadCustomPricing(): Record<string, ModelPriceConfig> {
  try {
    const raw = localStorage.getItem(PRICING_STORAGE_KEY)
    if (!raw) return {}
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) return {}
    const result: Record<string, ModelPriceConfig> = {}
    for (const [k, v] of Object.entries(parsed)) {
      if (
        typeof v === 'object' &&
        v !== null &&
        typeof (v as ModelPriceConfig).inputPer1M === 'number' &&
        typeof (v as ModelPriceConfig).outputPer1M === 'number'
      ) {
        result[k] = {
          inputPer1M: Math.max(0, (v as ModelPriceConfig).inputPer1M),
          outputPer1M: Math.max(0, (v as ModelPriceConfig).outputPer1M),
        }
      }
    }
    return result
  } catch {
    return {}
  }
}

function isUnknownModel(providerCode: string, modelName: string): boolean {
  return (
    providerCode.trim().toUpperCase() === 'UNKNOWN' ||
    modelName.trim().toUpperCase() === 'UNKNOWN'
  )
}

function getModelPrice(
  providerCode: string,
  modelName: string,
  customMap: Record<string, ModelPriceConfig>,
): ModelPriceConfig {
  const key = `${providerCode}::${modelName}`
  if (customMap[key]) return customMap[key]
  if (providerCode.toLowerCase() === 'mock' || providerCode.toLowerCase() === 'ollama') {
    return { inputPer1M: 0, outputPer1M: 0 }
  }
  const normalized = modelName.trim().toLowerCase()
  return DEFAULT_MODEL_PRICING[normalized] ?? { inputPer1M: 0, outputPer1M: 0 }
}

function resolveCheckBadge(status: string | null | undefined, message: string | null | undefined): {
  label: string
  className: string
} {
  const upper = (status ?? '').toUpperCase()
  if (upper === 'OK' || upper === 'HEALTHY' || upper === 'UP') {
    return { label: upper, className: 'badge badge-success' }
  }
  const msg = message ?? ''
  if (msg.includes('鉴权') || msg.includes('API Key') || msg.includes('401') || msg.includes('403')) {
    return { label: '鉴权失败 (AUTH_FAILED)', className: 'badge badge-warn' }
  }
  return { label: upper ? `不可达 (${upper})` : '异常', className: 'badge badge-danger' }
}

function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—'
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return value
  return d.toLocaleString('zh-CN', { hour12: false })
}

function formatNumber(n: number | null | undefined): string {
  if (n === null || n === undefined) return '0'
  return n.toLocaleString('zh-CN')
}

export function ModelsPage({
  providers,
  envProviders,
  userRole,
  onProvidersChanged,
}: ModelsPageProps) {
  const isAdmin = (userRole ?? '').toUpperCase() === 'ADMIN'
  const [activeTab, setActiveTab] = useState<ActiveTab>('providers')
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null)

  // 模型操作状态
  const [busyId, setBusyId] = useState<number | null>(null)
  const [testingId, setTestingId] = useState<number | null>(null)
  const [lastTestResult, setLastTestResult] = useState<ModelTestResultView | null>(null)

  // 新增/编辑弹窗状态
  const [modalOpen, setModalOpen] = useState(false)
  const [editingProvider, setEditingProvider] = useState<ModelProviderView | null>(null)
  const [form, setForm] = useState<ProviderFormState>(EMPTY_FORM)
  const [savingProvider, setSavingProvider] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  // 删除确认弹窗
  const [deleteTarget, setDeleteTarget] = useState<ModelProviderView | null>(null)
  const [deleting, setDeleting] = useState(false)

  // 路由策略状态
  const [routingOverview, setRoutingOverview] = useState<ModelRoutingOverview | null>(null)
  const [routingLoading, setRoutingLoading] = useState(false)
  const [routingDrafts, setRoutingDrafts] = useState<Record<string, RoutingDraft>>({})
  const [savingScene, setSavingScene] = useState<string | null>(null)

  // Token 用量统计状态
  const [usageOverview, setUsageOverview] = useState<ModelUsageOverview | null>(null)
  const [usageLoading, setUsageLoading] = useState(false)
  const [customPricing, setCustomPricing] = useState<Record<string, ModelPriceConfig>>(() =>
    loadCustomPricing(),
  )

  const syncRoutingDrafts = useCallback((overview: ModelRoutingOverview) => {
    const policyMap = new Map<string, ModelRoutingPolicyView>()
    for (const p of overview.policies) {
      policyMap.set(p.sceneKey, p)
    }
    const allKeys = Array.from(
      new Set([...overview.standardScenes, ...overview.policies.map((p) => p.sceneKey)]),
    )
    const nextDrafts: Record<string, RoutingDraft> = {}
    for (const key of allKeys) {
      const existing = policyMap.get(key)
      nextDrafts[key] = {
        primaryProviderId: existing?.primaryProviderId ?? null,
        fallbackProviderId: existing?.fallbackProviderId ?? null,
        requireTools: existing?.requireTools ?? false,
        maxRetries: existing?.maxRetries ?? 1,
        enabled: existing?.enabled ?? true,
      }
    }
    setRoutingDrafts(nextDrafts)
  }, [])

  const loadRouting = useCallback(async () => {
    setRoutingLoading(true)
    try {
      const data = await api.modelRouting()
      setRoutingOverview(data)
      syncRoutingDrafts(data)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '加载路由策略失败')
    } finally {
      setRoutingLoading(false)
    }
  }, [syncRoutingDrafts])

  const loadUsage = useCallback(async () => {
    setUsageLoading(true)
    try {
      const data = await api.modelUsage()
      setUsageOverview(data)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '加载 Token 用量统计失败')
    } finally {
      setUsageLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadRouting()
    void loadUsage()
  }, [loadRouting, loadUsage])

  const sceneRows = useMemo(() => {
    if (!routingOverview) return []
    const policyMap = new Map<string, ModelRoutingPolicyView>()
    for (const p of routingOverview.policies) {
      policyMap.set(p.sceneKey, p)
    }
    const keys = Array.from(
      new Set([...routingOverview.standardScenes, ...routingOverview.policies.map((p) => p.sceneKey)]),
    )
    return keys.map((sceneKey) => ({
      sceneKey,
      isStandard: routingOverview.standardScenes.includes(sceneKey),
      policy: policyMap.get(sceneKey) ?? null,
    }))
  }, [routingOverview])

  const openCreateModal = () => {
    setEditingProvider(null)
    setForm(EMPTY_FORM)
    setFormError(null)
    setModalOpen(true)
  }

  const openEditModal = (p: ModelProviderView) => {
    setEditingProvider(p)
    setForm({
      providerCode: p.providerCode,
      displayName: p.displayName,
      baseUrl: p.baseUrl,
      modelName: p.modelName,
      // 严禁在编辑时回显已有 apiKey
      apiKey: '',
      clearApiKey: false,
      temperature: String(p.temperature),
      maxTokens: p.maxTokens !== null && p.maxTokens !== undefined ? String(p.maxTokens) : '',
      supportsStreaming: p.supportsStreaming,
      supportsTools: p.supportsTools,
      supportsVision: p.supportsVision,
      supportsJson: p.supportsJson,
      priority: String(p.priority),
      enabled: p.enabled,
      isDefault: p.isDefault,
      systemLevel: false,
    })
    setFormError(null)
    setModalOpen(true)
  }

  const applyPreset = (preset: (typeof PROVIDER_PRESETS)[number]) => {
    setForm((prev) => ({
      ...prev,
      providerCode: preset.code,
      baseUrl: preset.baseUrl,
      modelName: preset.modelName,
      displayName: prev.displayName.trim() ? prev.displayName : `${preset.label} (${preset.modelName})`,
    }))
  }

  const handleSaveProvider = async (e: React.FormEvent) => {
    e.preventDefault()
    setFormError(null)
    const providerCode = form.providerCode.trim()
    const displayName = form.displayName.trim()
    const baseUrl = form.baseUrl.trim()
    const modelName = form.modelName.trim()

    if (!providerCode || !displayName || !baseUrl || !modelName) {
      setFormError('请填写 providerCode、显示名称、Base URL 与模型名称')
      return
    }

    const parsedTemp = Number(form.temperature)
    if (Number.isNaN(parsedTemp) || parsedTemp < 0 || parsedTemp > 2) {
      setFormError('Temperature 须为 0 ~ 2 之间的数值')
      return
    }

    const parsedPriority = Number(form.priority)
    if (Number.isNaN(parsedPriority)) {
      setFormError('Priority 须为有效整数')
      return
    }

    let parsedMaxTokens: number | null = null
    if (form.maxTokens.trim() !== '') {
      const val = Number(form.maxTokens)
      if (!Number.isInteger(val) || val <= 0) {
        setFormError('Max Tokens 须为正整数或留空')
        return
      }
      parsedMaxTokens = val
    }

    setSavingProvider(true)
    try {
      if (editingProvider) {
        const payload: ModelProviderUpdateRequest = {
          providerCode,
          displayName,
          baseUrl,
          modelName,
          temperature: parsedTemp,
          maxTokens: parsedMaxTokens,
          supportsStreaming: form.supportsStreaming,
          supportsTools: form.supportsTools,
          supportsVision: form.supportsVision,
          supportsJson: form.supportsJson,
          priority: Math.trunc(parsedPriority),
          enabled: form.enabled,
          isDefault: form.isDefault,
        }
        if (form.clearApiKey) {
          payload.clearApiKey = true
        } else if (form.apiKey.trim() !== '') {
          payload.apiKey = form.apiKey.trim()
        }
        await api.updateModelProvider(editingProvider.id, payload)
        setNoticeMsg(`已更新模型配置「${displayName}」`)
      } else {
        const payload: ModelProviderCreateRequest = {
          providerCode,
          displayName,
          baseUrl,
          modelName,
          ...(form.apiKey.trim() !== '' ? { apiKey: form.apiKey.trim() } : {}),
          temperature: parsedTemp,
          maxTokens: parsedMaxTokens,
          supportsStreaming: form.supportsStreaming,
          supportsTools: form.supportsTools,
          supportsVision: form.supportsVision,
          supportsJson: form.supportsJson,
          priority: Math.trunc(parsedPriority),
          enabled: form.enabled,
          isDefault: form.isDefault,
          systemLevel: form.systemLevel,
        }
        await api.createModelProvider(payload)
        setNoticeMsg(`已新增模型配置「${displayName}」`)
      }
      setModalOpen(false)
      setErrorMsg(null)
      await onProvidersChanged()
      void loadRouting()
    } catch (err) {
      setFormError(err instanceof Error ? err.message : '保存模型配置失败')
    } finally {
      setSavingProvider(false)
    }
  }

  const handleTestProvider = async (p: ModelProviderView) => {
    setTestingId(p.id)
    setErrorMsg(null)
    try {
      const res = await api.testModelProvider(p.id)
      setLastTestResult(res)
      setNoticeMsg(
        `测活完成「${p.displayName}」：${res.healthy ? '健康' : '异常'} (${res.status}) - ${res.message}`,
      )
      await onProvidersChanged()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '模型测活请求失败')
    } finally {
      setTestingId(null)
    }
  }

  const handleToggleProvider = async (p: ModelProviderView) => {
    setBusyId(p.id)
    setErrorMsg(null)
    try {
      const updated = await api.toggleModelProvider(p.id)
      setNoticeMsg(`模型「${updated.displayName}」已${updated.enabled ? '启用' : '停用'}`)
      await onProvidersChanged()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '切换启用状态失败')
    } finally {
      setBusyId(null)
    }
  }

  const handleSetDefault = async (p: ModelProviderView) => {
    setBusyId(p.id)
    setErrorMsg(null)
    try {
      const updated = await api.setDefaultModelProvider(p.id)
      setNoticeMsg(`已将「${updated.displayName}」设为默认模型`)
      await onProvidersChanged()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '设为默认失败')
    } finally {
      setBusyId(null)
    }
  }

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    setErrorMsg(null)
    try {
      await api.deleteModelProvider(deleteTarget.id)
      setNoticeMsg(`已删除模型配置「${deleteTarget.displayName}」`)
      setDeleteTarget(null)
      await onProvidersChanged()
      void loadRouting()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '删除模型失败')
    } finally {
      setDeleting(false)
    }
  }

  const updateDraft = (sceneKey: string, patch: Partial<RoutingDraft>) => {
    setRoutingDrafts((prev) => ({
      ...prev,
      [sceneKey]: {
        ...(prev[sceneKey] ?? {
          primaryProviderId: null,
          fallbackProviderId: null,
          requireTools: false,
          maxRetries: 1,
          enabled: true,
        }),
        ...patch,
      },
    }))
  }

  const handleSaveRouting = async (sceneKey: string) => {
    const draft = routingDrafts[sceneKey]
    if (!draft) return
    setSavingScene(sceneKey)
    setErrorMsg(null)
    try {
      const updated = await api.updateModelRouting(sceneKey, {
        primaryProviderId: draft.primaryProviderId,
        fallbackProviderId: draft.fallbackProviderId,
        requireTools: draft.requireTools,
        maxRetries: draft.maxRetries,
        enabled: draft.enabled,
      })
      setRoutingOverview((prev) => {
        if (!prev) return prev
        const exists = prev.policies.some((p) => p.sceneKey === sceneKey)
        const nextPolicies = exists
          ? prev.policies.map((p) => (p.sceneKey === sceneKey ? updated : p))
          : [...prev.policies, updated]
        return { ...prev, policies: nextPolicies }
      })
      setNoticeMsg(`已保存场景「${sceneKey}」路由策略`)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : `保存场景「${sceneKey}」失败`)
    } finally {
      setSavingScene(null)
    }
  }

  const successRateText = useMemo(() => {
    if (!usageOverview || usageOverview.totalRequests === 0) return '—'
    return `${((usageOverview.successRequests / usageOverview.totalRequests) * 100).toFixed(1)}%`
  }, [usageOverview])

  const totalEstimatedCost = useMemo(() => {
    if (!usageOverview) return 0
    return usageOverview.byModel.reduce((acc, row) => {
      if (row.providerCode.toLowerCase() === 'mock') return acc
      const price = getModelPrice(row.providerCode, row.modelName, customPricing)
      const cost =
        (row.promptTokens / 1_000_000) * price.inputPer1M +
        (row.completionTokens / 1_000_000) * price.outputPer1M
      return acc + cost
    }, 0)
  }, [usageOverview, customPricing])

  const hasUnpricedUnknownUsage = useMemo(() => {
    if (!usageOverview) return false
    return usageOverview.byModel.some((row) => {
      if (row.providerCode.toLowerCase() === 'mock') return false
      const key = `${row.providerCode}::${row.modelName}`
      return isUnknownModel(row.providerCode, row.modelName) && !customPricing[key]
    })
  }, [usageOverview, customPricing])

  function updateModelPrice(
    providerCode: string,
    modelName: string,
    field: 'inputPer1M' | 'outputPer1M',
    value: number,
  ) {
    const key = `${providerCode}::${modelName}`
    const safeVal = Number.isFinite(value) && value >= 0 ? value : 0
    setCustomPricing((prev) => {
      const current = getModelPrice(providerCode, modelName, prev)
      const next = {
        ...prev,
        [key]: {
          ...current,
          [field]: safeVal,
        },
      }
      try {
        localStorage.setItem(PRICING_STORAGE_KEY, JSON.stringify(next))
      } catch {
        // ignore storage quota errors
      }
      return next
    })
  }

  return (
    <div className="page-shell">
      <div className="page-header">
        <div>
          <h2>模型管理与路由中心</h2>
          <p className="page-sub">
            托管模型 {providers.length} 个 · 环境变量通道 {envProviders.length} 个 · 场景策略{' '}
            {sceneRows.length} 项
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn-secondary"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
            onClick={() => {
              void onProvidersChanged()
              void loadRouting()
              void loadUsage()
            }}
          >
            <RefreshCw size={14} />
            刷新全部
          </button>
          <button
            type="button"
            className="btn-primary"
            style={{ width: 'auto', display: 'inline-flex', alignItems: 'center', gap: 6 }}
            onClick={openCreateModal}
          >
            <Plus size={15} />
            新增托管模型
          </button>
        </div>
      </div>

      {/* 子视图切换 */}
      <div className="tab-switch" style={{ maxWidth: 520, gridTemplateColumns: 'repeat(3, 1fr)' }}>
        <button
          type="button"
          className={activeTab === 'providers' ? 'active' : ''}
          onClick={() => setActiveTab('providers')}
          style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
        >
          <Cpu size={14} />
          模型列表 ({providers.length})
        </button>
        <button
          type="button"
          className={activeTab === 'routing' ? 'active' : ''}
          onClick={() => setActiveTab('routing')}
          style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
        >
          <GitBranch size={14} />
          场景路由 ({sceneRows.length})
        </button>
        <button
          type="button"
          className={activeTab === 'usage' ? 'active' : ''}
          onClick={() => setActiveTab('usage')}
          style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
        >
          <BarChart3 size={14} />
          用量统计
        </button>
      </div>

      {errorMsg && (
        <div className="error-banner" style={{ marginBottom: 0, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <span>{errorMsg}</span>
          <button type="button" className="icon-btn" onClick={() => setErrorMsg(null)} aria-label="关闭错误提示">
            <X size={14} />
          </button>
        </div>
      )}

      {noticeMsg && (
        <div
          style={{
            background: 'rgba(16, 185, 129, 0.12)',
            border: '1px solid rgba(16, 185, 129, 0.4)',
            color: '#6ee7b7',
            padding: '10px 12px',
            borderRadius: 10,
            fontSize: 13,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
          }}
        >
          <span>{noticeMsg}</span>
          <button type="button" className="icon-btn" onClick={() => setNoticeMsg(null)} aria-label="关闭通知">
            <X size={14} />
          </button>
        </div>
      )}

      {/* 最近一次测活结果高亮条 */}
      {lastTestResult && activeTab === 'providers' && (
        <div
          className="card-item"
          style={{
            background: lastTestResult.healthy ? 'rgba(16, 185, 129, 0.08)' : 'rgba(239, 68, 68, 0.08)',
            borderColor: lastTestResult.healthy ? 'rgba(16, 185, 129, 0.4)' : 'rgba(239, 68, 68, 0.4)',
          }}
        >
          <div className="card-row">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {lastTestResult.healthy ? (
                <CheckCircle2 size={16} color="var(--success)" />
              ) : (
                <XCircle size={16} color="var(--danger)" />
              )}
              <strong>
                最新测活：{lastTestResult.provider.displayName} ({lastTestResult.provider.modelName})
              </strong>
              <span className={`badge ${lastTestResult.healthy ? '' : 'badge-danger'}`}>
                {lastTestResult.status}
              </span>
              {lastTestResult.latencyMs !== null && (
                <span className="badge">{lastTestResult.latencyMs} ms</span>
              )}
            </div>
            <button type="button" className="icon-btn" onClick={() => setLastTestResult(null)}>
              <X size={14} />
            </button>
          </div>
          <div style={{ color: 'var(--muted)', fontSize: 12 }}>
            {lastTestResult.message} · {formatDateTime(lastTestResult.checkedAt)}
          </div>
        </div>
      )}

      {/* Tab 1: 托管模型 + 环境变量默认通道 */}
      {activeTab === 'providers' && (
        <>
          <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: 15 }}>托管模型列表</h3>
              <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                按优先级与默认标识调度，API Key 仅脱敏展示
              </span>
            </div>

            {providers.length === 0 ? (
              <div
                className="card-item"
                style={{ padding: 28, textAlign: 'center', color: 'var(--muted)', background: 'var(--panel)' }}
              >
                暂无托管模型配置，请点击右上角「新增托管模型」添加或使用下方环境变量默认通道。
              </div>
            ) : (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(360px, 1fr))',
                  gap: 14,
                }}
              >
                {providers.map((p) => {
                  const isBusy = busyId === p.id
                  const isTesting = testingId === p.id
                  const checkOk =
                    p.lastCheckStatus?.toUpperCase() === 'OK' ||
                    p.lastCheckStatus?.toUpperCase() === 'HEALTHY' ||
                    p.lastCheckStatus?.toUpperCase() === 'UP'

                  return (
                    <div
                      key={p.id}
                      className="card-item"
                      style={{
                        background: 'var(--panel)',
                        padding: 16,
                        gap: 10,
                        borderColor: p.isDefault ? 'rgba(59, 130, 246, 0.55)' : 'var(--border)',
                      }}
                    >
                      <div className="card-row" style={{ alignItems: 'flex-start' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <strong style={{ fontSize: 15 }}>{p.displayName}</strong>
                            <span className="badge">{p.providerCode}</span>
                            {p.isDefault && (
                              <span
                                className="badge"
                                style={{ background: 'rgba(16, 185, 129, 0.16)', color: '#6ee7b7' }}
                              >
                                默认
                              </span>
                            )}
                            <span className={`badge ${p.enabled ? '' : 'badge-warn'}`}>
                              {p.enabled ? '已启用' : '已停用'}
                            </span>
                          </div>
                          <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                            模型：<code style={{ color: 'var(--text)' }}>{p.modelName}</code> · 优先级{' '}
                            {p.priority} · Temp {p.temperature}
                            {p.maxTokens ? ` · MaxTokens ${p.maxTokens}` : ''}
                          </div>
                        </div>
                      </div>

                      <div
                        style={{
                          fontSize: 12,
                          color: 'var(--muted)',
                          background: 'var(--bg)',
                          border: '1px solid var(--border)',
                          borderRadius: 8,
                          padding: '8px 10px',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 4,
                        }}
                      >
                        <div style={{ wordBreak: 'break-all' }}>
                          Endpoint：<span style={{ color: 'var(--text)' }}>{p.baseUrl}</span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <KeyRound size={12} />
                          <span>API Key：</span>
                          <span style={{ color: p.hasApiKey ? '#6ee7b7' : '#fcd34d' }}>
                            {p.hasApiKey ? p.apiKeyMask || '已配置' : '未配置'}
                          </span>
                        </div>
                      </div>

                      {/* 能力标签 */}
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        {p.supportsStreaming && <span className="tool-pill">Streaming</span>}
                        {p.supportsTools && <span className="tool-pill">Tools</span>}
                        {p.supportsVision && <span className="tool-pill">Vision</span>}
                        {p.supportsJson && <span className="tool-pill">JSON</span>}
                        {!p.supportsStreaming &&
                          !p.supportsTools &&
                          !p.supportsVision &&
                          !p.supportsJson && (
                            <span style={{ fontSize: 11, color: 'var(--muted)' }}>未声明扩展能力</span>
                          )}
                      </div>

                      {/* 最近测活状态 */}
                      <div
                        style={{
                          fontSize: 12,
                          color: 'var(--muted)',
                          borderTop: '1px dashed var(--border)',
                          paddingTop: 8,
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 2,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span>最近测活：</span>
                          {p.lastCheckStatus ? (
                            (() => {
                              const badge = resolveCheckBadge(p.lastCheckStatus, p.lastCheckMessage)
                              return <span className={badge.className}>{badge.label}</span>
                            })()
                          ) : (
                            <span>未测活</span>
                          )}
                          {p.lastCheckedAt && <span>· {formatDateTime(p.lastCheckedAt)}</span>}
                        </div>
                        {p.lastCheckMessage && (
                          <div style={{ wordBreak: 'break-word', color: 'var(--muted)' }}>
                            {p.lastCheckMessage}
                          </div>
                        )}
                      </div>

                      {/* 操作按钮区 */}
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
                        <button
                          type="button"
                          className="btn-secondary"
                          style={{ padding: '6px 10px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                          disabled={isTesting || isBusy}
                          onClick={() => void handleTestProvider(p)}
                        >
                          <Activity size={13} />
                          {isTesting ? '测活中...' : '一键测活'}
                        </button>
                        <button
                          type="button"
                          className="btn-secondary"
                          style={{ padding: '6px 10px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                          disabled={isBusy}
                          onClick={() => void handleToggleProvider(p)}
                        >
                          <Power size={13} />
                          {p.enabled ? '停用' : '启用'}
                        </button>
                        <button
                          type="button"
                          className="btn-secondary"
                          style={{ padding: '6px 10px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                          disabled={isBusy || p.isDefault}
                          onClick={() => void handleSetDefault(p)}
                        >
                          <Star size={13} />
                          {p.isDefault ? '已是默认' : '设为默认'}
                        </button>
                        <button
                          type="button"
                          className="btn-secondary"
                          style={{ padding: '6px 10px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                          disabled={isBusy}
                          onClick={() => openEditModal(p)}
                        >
                          <Edit3 size={13} />
                          编辑
                        </button>
                        <button
                          type="button"
                          className="btn-danger"
                          style={{ padding: '6px 10px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                          disabled={isBusy}
                          onClick={() => setDeleteTarget(p)}
                        >
                          <Trash2 size={13} />
                          删除
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </section>

          {/* 环境变量默认通道只读展示 */}
          <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <ShieldCheck size={16} color="var(--muted)" />
              <h3 style={{ margin: 0, fontSize: 15 }}>环境变量默认通道（只读）</h3>
            </div>
            {envProviders.length === 0 ? (
              <div className="card-item" style={{ background: 'var(--panel)', color: 'var(--muted)' }}>
                未检测到环境变量模型通道。
              </div>
            ) : (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
                  gap: 10,
                }}
              >
                {envProviders.map((ep) => (
                  <div key={`${ep.name}-${ep.model}`} className="card-item" style={{ background: 'var(--panel)', padding: 12 }}>
                    <div className="card-row">
                      <strong>{ep.name}</strong>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <span className={`badge ${ep.configured ? '' : 'badge-warn'}`}>
                          {ep.configured ? '已配置' : '未配置'}
                        </span>
                        {ep.active_by_default && (
                          <span
                            className="badge"
                            style={{ background: 'rgba(16, 185, 129, 0.16)', color: '#6ee7b7' }}
                          >
                            默认激活
                          </span>
                        )}
                      </div>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                      默认模型：<code style={{ color: 'var(--text)' }}>{ep.model || '—'}</code>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {/* Tab 2: 场景路由策略面板 */}
      {activeTab === 'routing' && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {!isAdmin && (
            <div className="badge badge-warn" style={{ borderRadius: 10, padding: '8px 12px', fontSize: 12 }}>
              全局场景路由策略支持查看；修改保存需要管理员（ADMIN）权限。
            </div>
          )}
          <div className="card-row">
            <div>
              <h3 style={{ margin: 0, fontSize: 15 }}>场景路由策略</h3>
              <p className="page-sub">
                为不同业务场景（standardScenes）绑定主通道、备选通道、工具能力约束与重试次数。
              </p>
            </div>
            <button
              type="button"
              className="btn-secondary"
              disabled={routingLoading}
              onClick={() => void loadRouting()}
            >
              {routingLoading ? '加载中...' : '刷新策略'}
            </button>
          </div>

          {routingLoading && !routingOverview ? (
            <div className="card-item" style={{ background: 'var(--panel)', padding: 24, color: 'var(--muted)' }}>
              正在加载场景路由策略...
            </div>
          ) : sceneRows.length === 0 ? (
            <div className="card-item" style={{ background: 'var(--panel)', padding: 24, color: 'var(--muted)' }}>
              暂无场景路由配置。
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {sceneRows.map(({ sceneKey, isStandard, policy }) => {
                const draft = routingDrafts[sceneKey] ?? {
                  primaryProviderId: null,
                  fallbackProviderId: null,
                  requireTools: false,
                  maxRetries: 1,
                  enabled: true,
                }
                const isSaving = savingScene === sceneKey

                return (
                  <div key={sceneKey} className="card-item" style={{ background: 'var(--panel)', padding: 14, gap: 10 }}>
                    <div className="card-row" style={{ flexWrap: 'wrap' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <strong style={{ fontSize: 14 }}>{sceneKey}</strong>
                        {isStandard && <span className="badge">标准场景</span>}
                        <span className={`badge ${draft.enabled ? '' : 'badge-warn'}`}>
                          {draft.enabled ? '已启用' : '已禁用'}
                        </span>
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                        {policy?.description ? `${policy.description} · ` : ''}
                        更新于 {formatDateTime(policy?.updatedAt)}
                      </div>
                    </div>

                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
                        gap: 10,
                        alignItems: 'end',
                      }}
                    >
                      <label className="field" style={{ marginBottom: 0 }}>
                        <span>主模型 (Primary)</span>
                        <select
                          value={draft.primaryProviderId ?? ''}
                          onChange={(e) =>
                            updateDraft(sceneKey, {
                              primaryProviderId: e.target.value ? Number(e.target.value) : null,
                            })
                          }
                        >
                          <option value="">自动 / 默认模型</option>
                          {providers.map((p) => (
                            <option key={p.id} value={p.id} disabled={!p.enabled}>
                              {p.displayName} ({p.providerCode}/{p.modelName}){!p.enabled ? ' [已停用]' : ''}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="field" style={{ marginBottom: 0 }}>
                        <span>备选模型 (Fallback)</span>
                        <select
                          value={draft.fallbackProviderId ?? ''}
                          onChange={(e) =>
                            updateDraft(sceneKey, {
                              fallbackProviderId: e.target.value ? Number(e.target.value) : null,
                            })
                          }
                        >
                          <option value="">无备选</option>
                          {providers.map((p) => (
                            <option key={p.id} value={p.id} disabled={!p.enabled}>
                              {p.displayName} ({p.providerCode}/{p.modelName}){!p.enabled ? ' [已停用]' : ''}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="field" style={{ marginBottom: 0 }}>
                        <span>最大重试次数 (0–2)</span>
                        <input
                          type="number"
                          min={0}
                          max={2}
                          value={draft.maxRetries}
                          onChange={(e) =>
                            updateDraft(sceneKey, {
                              maxRetries: Math.min(2, Math.max(0, Number(e.target.value) || 0)),
                            })
                          }
                        />
                      </label>

                      <div style={{ display: 'flex', gap: 14, alignItems: 'center', paddingBottom: 8 }}>
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, cursor: 'pointer' }}>
                          <input
                            type="checkbox"
                            checked={draft.requireTools}
                            onChange={(e) => updateDraft(sceneKey, { requireTools: e.target.checked })}
                          />
                          要求 Tools
                        </label>
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, cursor: 'pointer' }}>
                          <input
                            type="checkbox"
                            checked={draft.enabled}
                            onChange={(e) => updateDraft(sceneKey, { enabled: e.target.checked })}
                          />
                          启用
                        </label>
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                        <button
                          type="button"
                          className="btn-primary"
                          style={{ width: 'auto', padding: '9px 16px' }}
                          disabled={!isAdmin || isSaving}
                          title={!isAdmin ? '仅管理员可修改路由策略' : undefined}
                          onClick={() => void handleSaveRouting(sceneKey)}
                        >
                          {isSaving ? '保存中...' : '保存策略'}
                        </button>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </section>
      )}

      {/* Tab 3: Token 用量统计面板 */}
      {activeTab === 'usage' && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="card-row">
            <div>
              <h3 style={{ margin: 0, fontSize: 15 }}>Token 用量与调用审计</h3>
              <p className="page-sub">统计各模型请求量、成功率、Token 消耗及最近路由调用日志。</p>
            </div>
            <button
              type="button"
              className="btn-secondary"
              disabled={usageLoading}
              onClick={() => void loadUsage()}
            >
              {usageLoading ? '刷新中...' : '刷新用量'}
            </button>
          </div>

          {usageLoading && !usageOverview ? (
            <div className="card-item" style={{ background: 'var(--panel)', padding: 24, color: 'var(--muted)' }}>
              正在加载用量统计...
            </div>
          ) : !usageOverview ? (
            <div className="card-item" style={{ background: 'var(--panel)', padding: 24, color: 'var(--muted)' }}>
              暂无用量数据。
            </div>
          ) : (
            <>
              {/* 汇总指标卡片 */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                  gap: 12,
                }}
              >
                <div className="card-item" style={{ background: 'var(--panel)', padding: 14 }}>
                  <span style={{ fontSize: 12, color: 'var(--muted)' }}>总请求数</span>
                  <strong style={{ fontSize: 22 }}>{formatNumber(usageOverview.totalRequests)}</strong>
                  <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                    成功 {formatNumber(usageOverview.successRequests)} 次
                  </span>
                </div>
                <div className="card-item" style={{ background: 'var(--panel)', padding: 14 }}>
                  <span style={{ fontSize: 12, color: 'var(--muted)' }}>请求成功率</span>
                  <strong style={{ fontSize: 22, color: 'var(--success)' }}>{successRateText}</strong>
                  <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                    失败 {formatNumber(usageOverview.totalRequests - usageOverview.successRequests)} 次
                  </span>
                </div>
                <div className="card-item" style={{ background: 'var(--panel)', padding: 14 }}>
                  <span style={{ fontSize: 12, color: 'var(--muted)' }}>总 Token 消耗</span>
                  <strong style={{ fontSize: 22 }}>{formatNumber(usageOverview.totalTokens)}</strong>
                  <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                    Prompt {formatNumber(usageOverview.totalPromptTokens)} · Completion{' '}
                    {formatNumber(usageOverview.totalCompletionTokens)}
                  </span>
                </div>
                <div className="card-item" style={{ background: 'var(--panel)', padding: 14 }}>
                  <span style={{ fontSize: 12, color: 'var(--muted)' }}>估算总成本（参考费率）</span>
                  <strong style={{ fontSize: 22, color: hasUnpricedUnknownUsage ? '#fbbf24' : '#93c5fd' }}>
                    ¥ {totalEstimatedCost.toFixed(4)}
                  </strong>
                  <span style={{ fontSize: 12, color: hasUnpricedUnknownUsage ? '#fbbf24' : 'var(--muted)' }}>
                    {hasUnpricedUnknownUsage
                      ? '含未知模型 (UNKNOWN) 用量，总成本可能低估，请在下方补充单价'
                      : '仅计真实模型（Mock 计 ¥0），单价可下方自定义'}
                  </span>
                </div>
              </div>

              {/* byModel 分组表 */}
              <div className="card-item" style={{ background: 'var(--panel)', padding: 14 }}>
                <div className="card-row" style={{ flexWrap: 'wrap' }}>
                  <strong style={{ fontSize: 14 }}>按模型分组统计与成本估算 (byModel)</strong>
                  <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                    支持直接编辑输入/输出单价（¥ / 1M Tokens），自动保存于本地浏览器
                  </span>
                </div>
                {usageOverview.byModel.length === 0 ? (
                  <div style={{ color: 'var(--muted)', fontSize: 13 }}>暂无模型分组记录</div>
                ) : (
                  <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                      <thead>
                        <tr style={{ borderBottom: '1px solid var(--border)', color: 'var(--muted)', textAlign: 'left' }}>
                          <th style={{ padding: '8px 10px' }}>Provider</th>
                          <th style={{ padding: '8px 10px' }}>模型</th>
                          <th style={{ padding: '8px 10px' }}>统计口径</th>
                          <th style={{ padding: '8px 10px' }}>请求/成功</th>
                          <th style={{ padding: '8px 10px' }}>Prompt</th>
                          <th style={{ padding: '8px 10px' }}>Completion</th>
                          <th style={{ padding: '8px 10px' }}>Total</th>
                          <th style={{ padding: '8px 10px' }}>输入单价 (¥/1M)</th>
                          <th style={{ padding: '8px 10px' }}>输出单价 (¥/1M)</th>
                          <th style={{ padding: '8px 10px' }}>估算成本 (¥)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {usageOverview.byModel.map((row) => {
                          const isMock = row.providerCode.toLowerCase() === 'mock'
                          const isUnknown = !isMock && isUnknownModel(row.providerCode, row.modelName)
                          const key = `${row.providerCode}::${row.modelName}`
                          const hasCustomPrice = Boolean(customPricing[key])
                          const price = getModelPrice(row.providerCode, row.modelName, customPricing)
                          const rowCost = isMock
                            ? 0
                            : (row.promptTokens / 1_000_000) * price.inputPer1M +
                              (row.completionTokens / 1_000_000) * price.outputPer1M

                          return (
                            <tr
                              key={`${row.providerCode}-${row.modelName}`}
                              style={{ borderBottom: '1px solid rgba(38, 52, 77, 0.5)' }}
                            >
                              <td style={{ padding: '8px 10px' }}>
                                <span className={`badge ${isUnknown ? 'badge-warn' : ''}`}>{row.providerCode}</span>
                              </td>
                              <td style={{ padding: '8px 10px' }}>{row.modelName}</td>
                              <td style={{ padding: '8px 10px' }}>
                                <span
                                  className={`badge ${
                                    isMock ? 'badge-warn' : isUnknown ? 'badge-warn' : 'badge-success'
                                  }`}
                                >
                                  {isMock ? '估算 (Mock)' : isUnknown ? '未知模型 (UNKNOWN)' : '真实统计'}
                                </span>
                              </td>
                              <td style={{ padding: '8px 10px' }}>
                                {formatNumber(row.requestCount)} / {formatNumber(row.successCount)}
                              </td>
                              <td style={{ padding: '8px 10px' }}>{formatNumber(row.promptTokens)}</td>
                              <td style={{ padding: '8px 10px' }}>{formatNumber(row.completionTokens)}</td>
                              <td style={{ padding: '8px 10px', fontWeight: 600 }}>
                                {formatNumber(row.totalTokens)}
                              </td>
                              <td style={{ padding: '6px 10px' }}>
                                <input
                                  type="number"
                                  min={0}
                                  step={0.1}
                                  disabled={isMock}
                                  aria-label={`${row.modelName} 输入单价`}
                                  value={price.inputPer1M}
                                  onChange={(e) =>
                                    updateModelPrice(
                                      row.providerCode,
                                      row.modelName,
                                      'inputPer1M',
                                      Number(e.target.value),
                                    )
                                  }
                                  style={{
                                    width: 76,
                                    background: 'var(--bg)',
                                    border: '1px solid var(--border)',
                                    borderRadius: 6,
                                    padding: '4px 6px',
                                    fontSize: 12,
                                  }}
                                />
                              </td>
                              <td style={{ padding: '6px 10px' }}>
                                <input
                                  type="number"
                                  min={0}
                                  step={0.1}
                                  disabled={isMock}
                                  aria-label={`${row.modelName} 输出单价`}
                                  value={price.outputPer1M}
                                  onChange={(e) =>
                                    updateModelPrice(
                                      row.providerCode,
                                      row.modelName,
                                      'outputPer1M',
                                      Number(e.target.value),
                                    )
                                  }
                                  style={{
                                    width: 76,
                                    background: 'var(--bg)',
                                    border: '1px solid var(--border)',
                                    borderRadius: 6,
                                    padding: '4px 6px',
                                    fontSize: 12,
                                  }}
                                />
                              </td>
                              <td
                                style={{
                                  padding: '8px 10px',
                                  fontWeight: 600,
                                  color: isUnknown && !hasCustomPrice ? '#fbbf24' : '#93c5fd',
                                }}
                              >
                                {isUnknown && !hasCustomPrice ? '待定 (未知单价)' : `¥ ${rowCost.toFixed(4)}`}
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* recentLogs 最近日志 */}
              <div className="card-item" style={{ background: 'var(--panel)', padding: 14 }}>
                <strong style={{ fontSize: 14 }}>最近调用日志 (recentLogs)</strong>
                {usageOverview.recentLogs.length === 0 ? (
                  <div style={{ color: 'var(--muted)', fontSize: 13 }}>暂无调用日志</div>
                ) : (
                  <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                      <thead>
                        <tr style={{ borderBottom: '1px solid var(--border)', color: 'var(--muted)', textAlign: 'left' }}>
                          <th style={{ padding: '8px 10px' }}>时间</th>
                          <th style={{ padding: '8px 10px' }}>场景</th>
                          <th style={{ padding: '8px 10px' }}>模型</th>
                          <th style={{ padding: '8px 10px' }}>路由原因</th>
                          <th style={{ padding: '8px 10px' }}>Tokens</th>
                          <th style={{ padding: '8px 10px' }}>耗时</th>
                          <th style={{ padding: '8px 10px' }}>状态</th>
                          <th style={{ padding: '8px 10px' }}>错误信息</th>
                        </tr>
                      </thead>
                      <tbody>
                        {usageOverview.recentLogs.map((log) => (
                          <tr key={log.id} style={{ borderBottom: '1px solid rgba(38, 52, 77, 0.5)' }}>
                            <td style={{ padding: '8px 10px', whiteSpace: 'nowrap' }}>
                              {formatDateTime(log.createdAt)}
                            </td>
                            <td style={{ padding: '8px 10px' }}>{log.sceneKey || '—'}</td>
                            <td style={{ padding: '8px 10px' }}>
                              {log.providerCode} / {log.modelName}
                            </td>
                            <td style={{ padding: '8px 10px', color: 'var(--muted)' }}>
                              {log.routeReason || '—'}
                            </td>
                            <td style={{ padding: '8px 10px' }}>{formatNumber(log.totalTokens)}</td>
                            <td style={{ padding: '8px 10px', whiteSpace: 'nowrap' }}>{log.latencyMs} ms</td>
                            <td style={{ padding: '8px 10px' }}>
                              <span className={`badge ${log.success ? '' : 'badge-danger'}`}>
                                {log.success ? '成功' : '失败'}
                              </span>
                            </td>
                            <td style={{ padding: '8px 10px', color: '#fca5a5', maxWidth: 260, wordBreak: 'break-word' }}>
                              {log.errorMessage || '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}
        </section>
      )}

      {/* 新增 / 编辑模型弹窗 */}
      {modalOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="model-modal-title">
          <div className="modal-card" style={{ maxWidth: 620 }}>
            <div className="card-row" style={{ marginBottom: 14 }}>
              <h3 id="model-modal-title" style={{ margin: 0, fontSize: 16 }}>
                {editingProvider ? `编辑模型：${editingProvider.displayName}` : '新增托管模型'}
              </h3>
              <button type="button" className="icon-btn" onClick={() => setModalOpen(false)} aria-label="关闭弹窗">
                <X size={16} />
              </button>
            </div>

            {formError && <div className="error-banner">{formError}</div>}

            <form onSubmit={(e) => void handleSaveProvider(e)}>
              {/* 常用 providerCode 快捷选项 */}
              <div className="field">
                <span>Provider Code 快捷填充（也可下方自定义）</span>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {PROVIDER_PRESETS.map((preset) => (
                    <button
                      key={preset.code}
                      type="button"
                      className="chip"
                      style={{
                        padding: '5px 12px',
                        fontSize: 12,
                        borderColor: form.providerCode === preset.code ? 'var(--accent)' : 'var(--border)',
                      }}
                      onClick={() => applyPreset(preset)}
                    >
                      {preset.label} ({preset.code})
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <label className="field">
                  <span>Provider Code *</span>
                  <input
                    value={form.providerCode}
                    onChange={(e) => setForm((f) => ({ ...f, providerCode: e.target.value }))}
                    placeholder="如 deepseek / openai / ollama"
                    required
                  />
                </label>
                <label className="field">
                  <span>显示名称 *</span>
                  <input
                    value={form.displayName}
                    onChange={(e) => setForm((f) => ({ ...f, displayName: e.target.value }))}
                    placeholder="如 DeepSeek Chat"
                    required
                  />
                </label>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <label className="field">
                  <span>Base URL *</span>
                  <input
                    value={form.baseUrl}
                    onChange={(e) => setForm((f) => ({ ...f, baseUrl: e.target.value }))}
                    placeholder="https://api.deepseek.com/v1"
                    required
                  />
                </label>
                <label className="field">
                  <span>模型名称 (modelName) *</span>
                  <input
                    value={form.modelName}
                    onChange={(e) => setForm((f) => ({ ...f, modelName: e.target.value }))}
                    placeholder="deepseek-chat"
                    required
                  />
                </label>
              </div>

              <div className="field">
                <span>
                  API Key
                  {editingProvider
                    ? `（留空保持不变；当前状态：${editingProvider.hasApiKey ? editingProvider.apiKeyMask || '已配置' : '未配置'}）`
                    : '（本地 Ollama 可留空）'}
                </span>
                <input
                  type="password"
                  autoComplete="new-password"
                  value={form.apiKey}
                  disabled={editingProvider ? form.clearApiKey : false}
                  onChange={(e) => setForm((f) => ({ ...f, apiKey: e.target.value }))}
                  placeholder={editingProvider ? '留空表示保持原 API Key 不变' : 'sk-...'}
                />
                {editingProvider && (
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginTop: 4, fontSize: 12, color: 'var(--muted)', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={form.clearApiKey}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          clearApiKey: e.target.checked,
                          apiKey: e.target.checked ? '' : f.apiKey,
                        }))
                      }
                    />
                    清空已保存的 API Key (clearApiKey)
                  </label>
                )}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 }}>
                <label className="field">
                  <span>Temperature</span>
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    max={2}
                    value={form.temperature}
                    onChange={(e) => setForm((f) => ({ ...f, temperature: e.target.value }))}
                  />
                </label>
                <label className="field">
                  <span>Max Tokens（可选）</span>
                  <input
                    type="number"
                    min={1}
                    value={form.maxTokens}
                    onChange={(e) => setForm((f) => ({ ...f, maxTokens: e.target.value }))}
                    placeholder="不限"
                  />
                </label>
                <label className="field">
                  <span>优先级 (Priority)</span>
                  <input
                    type="number"
                    value={form.priority}
                    onChange={(e) => setForm((f) => ({ ...f, priority: e.target.value }))}
                  />
                </label>
              </div>

              <div className="field">
                <span>模型能力开关</span>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={form.supportsStreaming}
                      onChange={(e) => setForm((f) => ({ ...f, supportsStreaming: e.target.checked }))}
                    />
                    Streaming
                  </label>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={form.supportsTools}
                      onChange={(e) => setForm((f) => ({ ...f, supportsTools: e.target.checked }))}
                    />
                    Tools
                  </label>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={form.supportsVision}
                      onChange={(e) => setForm((f) => ({ ...f, supportsVision: e.target.checked }))}
                    />
                    Vision
                  </label>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={form.supportsJson}
                      onChange={(e) => setForm((f) => ({ ...f, supportsJson: e.target.checked }))}
                    />
                    JSON
                  </label>
                </div>
              </div>

              <div className="field">
                <span>状态与作用域</span>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={form.enabled}
                      onChange={(e) => setForm((f) => ({ ...f, enabled: e.target.checked }))}
                    />
                    启用 (enabled)
                  </label>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={form.isDefault}
                      onChange={(e) => setForm((f) => ({ ...f, isDefault: e.target.checked }))}
                    />
                    设为默认 (isDefault)
                  </label>
                  {!editingProvider && isAdmin && (
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={form.systemLevel}
                        onChange={(e) => setForm((f) => ({ ...f, systemLevel: e.target.checked }))}
                      />
                      系统级配置 (systemLevel)
                    </label>
                  )}
                </div>
              </div>

              <div className="modal-actions" style={{ marginTop: 18 }}>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setModalOpen(false)}
                  disabled={savingProvider}
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="btn-primary"
                  style={{ width: 'auto' }}
                  disabled={savingProvider}
                >
                  {savingProvider ? '保存中...' : editingProvider ? '保存修改' : '确认新增'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 删除二次确认弹窗 */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="确认删除模型配置"
        description={
          deleteTarget
            ? `确定要删除托管模型「${deleteTarget.displayName}」(${deleteTarget.providerCode}/${deleteTarget.modelName}) 吗？此操作不可撤销。`
            : ''
        }
        confirmText="确认删除"
        cancelText="取消"
        danger
        loading={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  )
}
