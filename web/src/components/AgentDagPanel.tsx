import { useState } from 'react'
import {
  ChevronDown,
  ChevronUp,
  Cpu,
  GitBranch,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Square,
  X,
} from 'lucide-react'
import type {
  AgentStepExecutionResult,
  AgentTaskStepView,
  AgentTaskView,
  ChatAgentTaskSummary,
  PendingAction,
} from '../types'
import { ConfirmDialog } from './ConfirmDialog'

function getStatusBadgeClass(status: string): string {
  const upper = status.toUpperCase()
  if (upper === 'COMPLETED') return 'badge badge-success'
  if (upper === 'WAITING_APPROVAL' || upper === 'PAUSED') return 'badge badge-warn'
  if (upper === 'FAILED' || upper === 'CANCELLED') return 'badge badge-danger'
  return 'badge'
}

function parseStepOutputSummary(outputJson: string | null): string {
  if (!outputJson) return ''
  try {
    const parsed: unknown = JSON.parse(outputJson)
    if (typeof parsed === 'object' && parsed !== null) {
      const record = parsed as Record<string, unknown>
      if (typeof record.output_summary === 'string' && record.output_summary.trim()) {
        return record.output_summary
      }
      if (typeof record.summary === 'string' && record.summary.trim()) {
        return record.summary
      }
    }
    return outputJson
  } catch {
    return outputJson
  }
}

interface AgentDagTaskCardProps {
  task: AgentTaskView
  pendingActions: PendingAction[]
  busyAction: string | null
  onExecute: (taskId: number) => Promise<void>
  onPause: (taskId: number) => Promise<void>
  onResume: (taskId: number) => Promise<void>
  onCancel: (taskId: number) => Promise<void>
  onRetryStep: (taskId: number, stepKey: string) => Promise<void>
  onRefresh: (taskId: number) => Promise<void>
  onResolveAction: (actionId: number, approve: boolean) => Promise<void>
  onClose?: () => void
}

export function AgentDagTaskCard({
  task,
  pendingActions,
  busyAction,
  onExecute,
  onPause,
  onResume,
  onCancel,
  onRetryStep,
  onRefresh,
  onResolveAction,
  onClose,
}: AgentDagTaskCardProps) {
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(false)

  const upperStatus = task.status.toUpperCase()
  const completedCount = task.steps.filter(
    (s) => s.status.toUpperCase() === 'COMPLETED' || s.status.toUpperCase() === 'SKIPPED',
  ).length

  const canExecute =
    upperStatus === 'PLANNING' ||
    upperStatus === 'RUNNING' ||
    upperStatus === 'WAITING_APPROVAL' ||
    upperStatus === 'FAILED' ||
    upperStatus === 'PENDING'
  const canPause =
    upperStatus === 'PLANNING' ||
    upperStatus === 'RUNNING' ||
    upperStatus === 'WAITING_APPROVAL'
  const canResume = upperStatus === 'PAUSED'
  const canCancel =
    upperStatus !== 'COMPLETED' && upperStatus !== 'FAILED' && upperStatus !== 'CANCELLED'
  const isBusy = busyAction !== null

  return (
    <section className="dag-panel" aria-label={`Agent 工作流任务 #${task.id}`}>
      <div className="dag-panel-head">
        <div className="dag-panel-title-wrap">
          <GitBranch size={16} color="#3b82f6" />
          <strong>工作流 #{task.id}</strong>
          <span className={getStatusBadgeClass(task.status)}>{task.status}</span>
          {task.intentType && <span className="badge">{task.intentType}</span>}
          <span className="badge">{task.executionMode}</span>
          <span className="dag-progress-text">
            进度 {completedCount}/{task.steps.length}
          </span>
        </div>

        <div className="dag-actions">
          {canExecute && (
            <button
              type="button"
              className="btn-xs btn-xs-primary"
              disabled={isBusy}
              onClick={() => void onExecute(task.id)}
            >
              <Play size={12} />
              <span>{busyAction === 'execute' ? '执行中...' : '执行'}</span>
            </button>
          )}
          {canPause && (
            <button
              type="button"
              className="btn-xs"
              disabled={isBusy}
              onClick={() => void onPause(task.id)}
            >
              <Pause size={12} />
              <span>{busyAction === 'pause' ? '暂停中...' : '暂停'}</span>
            </button>
          )}
          {canResume && (
            <button
              type="button"
              className="btn-xs btn-xs-primary"
              disabled={isBusy}
              onClick={() => void onResume(task.id)}
            >
              <Play size={12} />
              <span>{busyAction === 'resume' ? '恢复中...' : '恢复'}</span>
            </button>
          )}
          {canCancel && (
            <button
              type="button"
              className="btn-xs btn-xs-danger"
              disabled={isBusy}
              onClick={() => setConfirmCancelOpen(true)}
            >
              <Square size={12} />
              <span>取消</span>
            </button>
          )}
          <button
            type="button"
            className="btn-xs"
            disabled={isBusy}
            onClick={() => void onRefresh(task.id)}
            title="刷新任务状态"
          >
            <RefreshCw size={12} />
            <span>刷新</span>
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setCollapsed((v) => !v)}
            title={collapsed ? '展开步骤' : '收起步骤'}
          >
            {collapsed ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
          </button>
          {onClose && (
            <button type="button" className="icon-btn" onClick={onClose} title="关闭任务卡片">
              <X size={15} />
            </button>
          )}
        </div>
      </div>

      <div className="dag-goal">目标：{task.goal}</div>

      {task.errorMessage && (
        <div className="error-banner" style={{ marginBottom: 8, padding: '8px 10px', fontSize: 12 }}>
          任务异常：{task.errorMessage}
        </div>
      )}

      {!collapsed && (
        <div className="dag-steps-list">
          {task.steps.map((step: AgentTaskStepView) => {
            const stepUpper = step.status.toUpperCase()
            const linkedPending =
              step.pendingActionId !== null
                ? pendingActions.find((a) => a.id === step.pendingActionId && a.status === 'PENDING')
                : undefined
            const canRetry =
              stepUpper === 'FAILED' &&
              step.attemptCount < step.maxAttempts &&
              upperStatus !== 'COMPLETED' &&
              upperStatus !== 'CANCELLED'
            const outputSummary = parseStepOutputSummary(step.outputJson)

            return (
              <div key={step.id} className="dag-step-card">
                <div className="dag-step-head">
                  <div className="dag-step-title-wrap">
                    <code className="step-key-code">{step.stepKey}</code>
                    <strong>{step.title}</strong>
                    <span className="badge">{step.agentRole}</span>
                    <span className={getStatusBadgeClass(step.status)}>{step.status}</span>
                  </div>
                  <div className="dag-step-meta">
                    <span className="step-model-tag">
                      <Cpu size={11} />
                      <span>
                        {step.assignedProviderCode && step.assignedModelName
                          ? `${step.assignedProviderCode}/${step.assignedModelName}`
                          : step.modelPolicyKey || '默认路由'}
                      </span>
                    </span>
                    <span>
                      尝试 {step.attemptCount}/{step.maxAttempts}
                    </span>
                  </div>
                </div>

                {(step.dependsOn.length > 0 || step.conflictKey || step.requiresApproval) && (
                  <div className="dag-step-tags">
                    {step.dependsOn.length > 0 && (
                      <span className="step-tag">依赖：{step.dependsOn.join(', ')}</span>
                    )}
                    {step.conflictKey && <span className="step-tag">串行锁：{step.conflictKey}</span>}
                    {step.requiresApproval && <span className="step-tag warn">需人工审批</span>}
                  </div>
                )}

                {outputSummary && (
                  <pre className="dag-step-output">{outputSummary}</pre>
                )}

                {step.errorMessage && (
                  <div className="dag-step-error">错误：{step.errorMessage}</div>
                )}

                {(linkedPending || canRetry) && (
                  <div className="dag-step-actions">
                    {linkedPending && (
                      <div className="dag-step-approval">
                        <span className="dag-approval-text">
                          <ShieldAlert size={13} color="#f59e0b" />
                          <span>
                            [{linkedPending.actionType}] {linkedPending.description}
                          </span>
                        </span>
                        <div className="pending-actions">
                          <button
                            type="button"
                            className="btn-sm btn-approve"
                            disabled={isBusy}
                            onClick={() => void onResolveAction(linkedPending.id, true)}
                          >
                            确认批准
                          </button>
                          <button
                            type="button"
                            className="btn-sm btn-reject"
                            disabled={isBusy}
                            onClick={() => void onResolveAction(linkedPending.id, false)}
                          >
                            拒绝
                          </button>
                        </div>
                      </div>
                    )}
                    {canRetry && (
                      <button
                        type="button"
                        className="btn-xs"
                        disabled={isBusy}
                        onClick={() => void onRetryStep(task.id, step.stepKey)}
                      >
                        <RotateCcw size={12} />
                        <span>{busyAction === `retry:${step.stepKey}` ? '重试中...' : '重试步骤'}</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {task.finalSummary && (
        <div className="dag-final-summary">
          <strong>执行摘要（仅供参考）：</strong>
          <pre className="dag-step-output">{task.finalSummary}</pre>
        </div>
      )}

      <ConfirmDialog
        open={confirmCancelOpen}
        title="确认取消工作流任务"
        description={`确定要取消工作流任务 #${task.id}（${task.goal}）吗？未执行步骤与关联待审批单将一并取消。`}
        confirmText="确认取消"
        loading={busyAction === 'cancel'}
        onConfirm={() => {
          void onCancel(task.id).finally(() => setConfirmCancelOpen(false))
        }}
        onCancel={() => setConfirmCancelOpen(false)}
      />
    </section>
  )
}

interface InlineDagSummaryCardProps {
  summary?: ChatAgentTaskSummary | null
  liveStatus?: string | null
  liveSteps?: AgentStepExecutionResult[]
}

export function InlineDagSummaryCard({
  summary,
  liveStatus,
  liveSteps = [],
}: InlineDagSummaryCardProps) {
  const [expanded, setExpanded] = useState(true)

  const steps = summary?.step_results?.length ? summary.step_results : liveSteps
  const status = summary?.status || liveStatus
  if (!status && steps.length === 0) {
    return null
  }

  return (
    <div className="inline-dag-card">
      <div className="inline-dag-head" onClick={() => setExpanded((v) => !v)}>
        <div className="dag-panel-title-wrap">
          <GitBranch size={14} color="#3b82f6" />
          <span>多 Agent DAG 执行摘要</span>
          {status && <span className={getStatusBadgeClass(status)}>{status}</span>}
          {summary?.task_id !== null && summary?.task_id !== undefined && (
            <span className="badge">工单 #{summary.task_id}</span>
          )}
          {summary?.usage && (
            <span className="badge">Tokens {summary.usage.total_tokens}</span>
          )}
        </div>
        <button type="button" className="icon-btn" aria-label="展开或收起 DAG 摘要">
          {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>
      </div>

      {expanded && steps.length > 0 && (
        <div className="inline-dag-steps">
          {steps.map((s, idx) => (
            <div key={`${s.step_key}-${idx}`} className="inline-dag-step">
              <div className="card-row" style={{ flexWrap: 'wrap' }}>
                <div className="dag-step-title-wrap">
                  <code className="step-key-code">{s.step_key}</code>
                  <span className="badge">{s.agent_role}</span>
                  <span className={getStatusBadgeClass(s.status)}>{s.status}</span>
                </div>
                <span className="step-model-tag">
                  {s.assigned_provider && s.assigned_model
                    ? `${s.assigned_provider}/${s.assigned_model}`
                    : s.model_policy_key}
                  {s.latency_ms > 0 ? ` · ${s.latency_ms}ms` : ''}
                </span>
              </div>
              {s.output_summary && (
                <pre className="dag-step-output">{s.output_summary}</pre>
              )}
              {s.error_message && (
                <div className="dag-step-error">错误：{s.error_message}</div>
              )}
            </div>
          ))}
        </div>
      )}

      {expanded && summary?.working_memories && summary.working_memories.length > 0 && (
        <div className="inline-dag-memories">
          工作记忆产出：{summary.working_memories.length} 条
        </div>
      )}
    </div>
  )
}
