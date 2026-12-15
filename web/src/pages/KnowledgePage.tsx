import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ChevronDown,
  ChevronRight,
  Database,
  FileText,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
  Upload,
} from 'lucide-react'
import { api } from '../api'
import { ConfirmDialog } from '../components/ConfirmDialog'
import type {
  KnowledgeBaseView,
  KnowledgeDocumentView,
  KnowledgeSearchResponse,
} from '../types'

interface KnowledgePageProps {
  knowledgeBases: KnowledgeBaseView[]
  onKnowledgeBasesChanged: () => Promise<void>
}

const ALLOWED_EXTENSIONS = ['.txt', '.md', '.pdf', '.docx']

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function getStatusBadgeStyle(status: string): {
  background: string
  color: string
  border: string
} {
  const upper = status.toUpperCase()
  if (upper === 'READY' || upper === 'INDEXED') {
    return {
      background: 'rgba(16, 185, 129, 0.16)',
      color: '#6ee7b7',
      border: '1px solid rgba(16, 185, 129, 0.35)',
    }
  }
  if (upper === 'PROCESSING' || upper === 'PARSING') {
    return {
      background: 'rgba(245, 158, 11, 0.16)',
      color: '#fcd34d',
      border: '1px solid rgba(245, 158, 11, 0.35)',
    }
  }
  if (upper === 'FAILED') {
    return {
      background: 'rgba(239, 68, 68, 0.16)',
      color: '#fca5a5',
      border: '1px solid rgba(239, 68, 68, 0.35)',
    }
  }
  return {
    background: 'var(--accent-soft)',
    color: '#93c5fd',
    border: '1px solid rgba(59, 130, 246, 0.35)',
  }
}

export function KnowledgePage({
  knowledgeBases,
  onKnowledgeBasesChanged,
}: KnowledgePageProps) {
  const [selectedKbId, setSelectedKbId] = useState<number | null>(null)

  // 创建知识库弹窗状态
  const [createOpen, setCreateOpen] = useState(false)
  const [kbName, setKbName] = useState('')
  const [kbDescription, setKbDescription] = useState('')
  const [kbScopeType, setKbScopeType] = useState('PERSONAL')
  const [creatingKb, setCreatingKb] = useState(false)
  const [kbError, setKbError] = useState<string | null>(null)

  // 删除知识库确认框
  const [deleteKbTarget, setDeleteKbTarget] = useState<KnowledgeBaseView | null>(null)
  const [deletingKb, setDeletingKb] = useState(false)

  // 文档列表与上传状态
  const [documents, setDocuments] = useState<KnowledgeDocumentView[]>([])
  const [docsLoading, setDocsLoading] = useState(false)
  const [docsError, setDocsError] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const [reindexingDocId, setReindexingDocId] = useState<number | null>(null)
  const [deleteDocTarget, setDeleteDocTarget] = useState<KnowledgeDocumentView | null>(null)
  const [deletingDoc, setDeletingDoc] = useState(false)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  // 混合检索调试状态
  const [searchQuery, setSearchQuery] = useState('')
  const [topK, setTopK] = useState(5)
  const [scoreThreshold, setScoreThreshold] = useState(0.1)
  const [searching, setSearching] = useState(false)
  const [searchError, setSearchError] = useState<string | null>(null)
  const [searchResult, setSearchResult] = useState<KnowledgeSearchResponse | null>(null)
  const [contextExpanded, setContextExpanded] = useState(false)

  const selectedKb = useMemo(
    () => knowledgeBases.find((kb) => kb.id === selectedKbId) ?? null,
    [knowledgeBases, selectedKbId],
  )

  const loadDocuments = useCallback(async (kbId: number) => {
    setDocsLoading(true)
    setDocsError(null)
    try {
      const list = await api.knowledgeDocuments(kbId)
      setDocuments(list)
    } catch (err) {
      setDocsError(err instanceof Error ? err.message : '加载文档列表失败')
      setDocuments([])
    } finally {
      setDocsLoading(false)
    }
  }, [])

  // 选中知识库变化时自动加载文档列表，并重置检索调试结果
  useEffect(() => {
    setSearchResult(null)
    setSearchError(null)
    setContextExpanded(false)
    if (selectedKbId == null) {
      setDocuments([])
      setDocsError(null)
      return
    }
    let cancelled = false
    setDocsLoading(true)
    setDocsError(null)
    api
      .knowledgeDocuments(selectedKbId)
      .then((list) => {
        if (!cancelled) setDocuments(list)
      })
      .catch((err) => {
        if (!cancelled) {
          setDocsError(err instanceof Error ? err.message : '加载文档列表失败')
          setDocuments([])
        }
      })
      .finally(() => {
        if (!cancelled) setDocsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [selectedKbId])

  // 若当前选中 ID 已不在列表中，清空选中态
  useEffect(() => {
    if (selectedKbId != null && !knowledgeBases.some((kb) => kb.id === selectedKbId)) {
      setSelectedKbId(null)
    }
  }, [knowledgeBases, selectedKbId])

  const handleCreateKb = async (e: React.FormEvent) => {
    e.preventDefault()
    const trimmedName = kbName.trim()
    if (!trimmedName) {
      setKbError('请输入知识库名称')
      return
    }
    setCreatingKb(true)
    setKbError(null)
    try {
      const created = await api.createKnowledgeBase({
        name: trimmedName,
        description: kbDescription.trim() || undefined,
        scopeType: kbScopeType || 'PERSONAL',
      })
      setCreateOpen(false)
      setKbName('')
      setKbDescription('')
      setKbScopeType('PERSONAL')
      await onKnowledgeBasesChanged()
      setSelectedKbId(created.id)
    } catch (err) {
      setKbError(err instanceof Error ? err.message : '创建知识库失败')
    } finally {
      setCreatingKb(false)
    }
  }

  const handleConfirmDeleteKb = async () => {
    if (!deleteKbTarget) return
    setDeletingKb(true)
    setKbError(null)
    try {
      await api.deleteKnowledgeBase(deleteKbTarget.id)
      const deletedId = deleteKbTarget.id
      setDeleteKbTarget(null)
      if (selectedKbId === deletedId) {
        setSelectedKbId(null)
        setDocuments([])
        setSearchResult(null)
      }
      await onKnowledgeBasesChanged()
    } catch (err) {
      setKbError(err instanceof Error ? err.message : '删除知识库失败')
      setDeleteKbTarget(null)
    } finally {
      setDeletingKb(false)
    }
  }

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || !selectedKb) return

    const lowerName = file.name.toLowerCase()
    const hasAllowedExt = ALLOWED_EXTENSIONS.some((ext) => lowerName.endsWith(ext))
    if (!hasAllowedExt) {
      setDocsError(`仅支持上传 ${ALLOWED_EXTENSIONS.join(' / ')} 格式文件`)
      return
    }

    setUploading(true)
    setDocsError(null)
    try {
      await api.uploadKnowledgeDocument(selectedKb.id, file)
      await Promise.all([loadDocuments(selectedKb.id), onKnowledgeBasesChanged()])
    } catch (err) {
      setDocsError(err instanceof Error ? err.message : '上传文档失败')
    } finally {
      setUploading(false)
    }
  }

  const handleReindexDoc = async (doc: KnowledgeDocumentView) => {
    if (!selectedKb) return
    setReindexingDocId(doc.id)
    setDocsError(null)
    try {
      await api.reindexKnowledgeDocument(doc.id)
      await Promise.all([loadDocuments(selectedKb.id), onKnowledgeBasesChanged()])
    } catch (err) {
      setDocsError(err instanceof Error ? err.message : '重索引失败')
    } finally {
      setReindexingDocId(null)
    }
  }

  const handleConfirmDeleteDoc = async () => {
    if (!deleteDocTarget || !selectedKb) return
    setDeletingDoc(true)
    setDocsError(null)
    try {
      await api.deleteKnowledgeDocument(deleteDocTarget.id)
      setDeleteDocTarget(null)
      await Promise.all([loadDocuments(selectedKb.id), onKnowledgeBasesChanged()])
    } catch (err) {
      setDocsError(err instanceof Error ? err.message : '删除文档失败')
      setDeleteDocTarget(null)
    } finally {
      setDeletingDoc(false)
    }
  }

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedKb) return
    const trimmed = searchQuery.trim()
    if (!trimmed) {
      setSearchError('请输入检索查询词')
      return
    }
    const safeTopK = Math.min(20, Math.max(1, Math.round(Number(topK) || 5)))
    const safeThreshold = Math.min(1, Math.max(0, Number(scoreThreshold) || 0))
    setSearching(true)
    setSearchError(null)
    try {
      const res = await api.searchKnowledgeBase(selectedKb.id, {
        query: trimmed,
        topK: safeTopK,
        scoreThreshold: safeThreshold,
      })
      setSearchResult(res)
      setContextExpanded(false)
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : '混合检索失败')
    } finally {
      setSearching(false)
    }
  }

  return (
    <div className="page-shell" style={{ gap: 16 }}>
      <div className="page-header">
        <div>
          <h2>知识库管理与检索调试</h2>
          <p className="page-sub">
            管理个人/共享知识库、上传文档切块索引，并实时调试混合检索召回效果（共 {knowledgeBases.length} 个知识库）。
          </p>
        </div>
        <button
          type="button"
          className="btn-primary"
          style={{ width: 'auto', display: 'inline-flex', alignItems: 'center', gap: 6 }}
          onClick={() => {
            setKbError(null)
            setCreateOpen(true)
          }}
        >
          <Plus size={16} />
          新建知识库
        </button>
      </div>

      {kbError && <div className="error-banner">{kbError}</div>}

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '320px minmax(0, 1fr)',
          gap: 16,
          flex: 1,
          minHeight: 0,
        }}
      >
        {/* 左侧知识库列表 */}
        <section
          style={{
            background: 'var(--panel)',
            border: '1px solid var(--border)',
            borderRadius: 12,
            padding: 14,
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
            minHeight: 360,
            overflowY: 'auto',
          }}
        >
          <div className="card-row">
            <span style={{ fontSize: 13, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Database size={15} />
              知识库列表
            </span>
            <span className="badge">{knowledgeBases.length}</span>
          </div>

          {knowledgeBases.length === 0 ? (
            <div className="empty-state" style={{ padding: '32px 12px', fontSize: 13 }}>
              暂无知识库，点击右上角“新建知识库”创建。
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {knowledgeBases.map((kb) => {
                const active = kb.id === selectedKbId
                return (
                  <div
                    key={kb.id}
                    className="card-item"
                    onClick={() => setSelectedKbId(kb.id)}
                    style={{
                      cursor: 'pointer',
                      borderColor: active ? 'var(--accent)' : 'var(--border)',
                      background: active ? 'var(--accent-soft)' : 'var(--bg)',
                    }}
                  >
                    <div className="card-row">
                      <strong
                        style={{
                          fontSize: 14,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {kb.name}
                      </strong>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                        <span className="badge">{kb.scopeType}</span>
                        <button
                          type="button"
                          className="icon-btn"
                          title="删除知识库"
                          aria-label={`删除知识库 ${kb.name}`}
                          onClick={(e) => {
                            e.stopPropagation()
                            setDeleteKbTarget(kb)
                          }}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>

                    {kb.description && (
                      <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.45 }}>
                        {kb.description}
                      </div>
                    )}

                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: 12,
                        color: 'var(--muted)',
                      }}
                    >
                      <span>文档：{kb.documentCount}</span>
                      <span>分块：{kb.totalChunks}</span>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </section>

        {/* 右侧：文档管理区 + 混合检索调试区 */}
        <section
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 16,
            minWidth: 0,
          }}
        >
          {!selectedKb ? (
            <div
              style={{
                background: 'var(--panel)',
                border: '1px solid var(--border)',
                borderRadius: 12,
                padding: 40,
                textAlign: 'center',
                color: 'var(--muted)',
                fontSize: 14,
              }}
            >
              请在左侧选择一个知识库，查看文档列表或进行混合检索调试。
            </div>
          ) : (
            <>
              {/* 文档管理区 */}
              <div
                style={{
                  background: 'var(--panel)',
                  border: '1px solid var(--border)',
                  borderRadius: 12,
                  padding: 16,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 12,
                }}
              >
                <div className="card-row" style={{ flexWrap: 'wrap' }}>
                  <div>
                    <h3 style={{ margin: 0, fontSize: 15, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <FileText size={16} />
                      文档管理 · {selectedKb.name}
                    </h3>
                    <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--muted)' }}>
                      支持上传 .txt / .md / .pdf / .docx 文档；当前共 {documents.length} 份文档，{selectedKb.totalChunks} 个分块。
                    </p>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".txt,.md,.pdf,.docx"
                      style={{ display: 'none' }}
                      onChange={handleFileSelected}
                    />
                    <button
                      type="button"
                      className="btn-secondary"
                      disabled={docsLoading}
                      onClick={() => loadDocuments(selectedKb.id)}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                    >
                      <RefreshCw size={14} />
                      刷新
                    </button>
                    <button
                      type="button"
                      className="btn-primary"
                      style={{ width: 'auto', padding: '8px 14px', fontSize: 13, display: 'inline-flex', alignItems: 'center', gap: 6 }}
                      disabled={uploading}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <Upload size={14} />
                      {uploading ? '上传索引中...' : '上传文档'}
                    </button>
                  </div>
                </div>

                {docsError && <div className="error-banner" style={{ marginBottom: 0 }}>{docsError}</div>}

                {docsLoading ? (
                  <div style={{ fontSize: 13, color: 'var(--muted)', padding: '16px 0' }}>
                    正在加载文档列表...
                  </div>
                ) : documents.length === 0 ? (
                  <div style={{ fontSize: 13, color: 'var(--muted)', padding: '16px 0' }}>
                    该知识库暂无文档，点击“上传文档”添加资料。
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {documents.map((doc) => {
                      const statusStyle = getStatusBadgeStyle(doc.status)
                      const isReindexing = reindexingDocId === doc.id
                      return (
                        <div key={doc.id} className="card-item">
                          <div className="card-row" style={{ flexWrap: 'wrap' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                              <strong
                                style={{
                                  fontSize: 13,
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                {doc.filename}
                              </strong>
                              <span className="badge">{doc.fileExt}</span>
                              <span
                                className="badge"
                                style={{
                                  background: statusStyle.background,
                                  color: statusStyle.color,
                                  border: statusStyle.border,
                                }}
                              >
                                {doc.status}
                              </span>
                            </div>

                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                              <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                                {formatFileSize(doc.fileSize)} · {doc.chunkCount} 块
                              </span>
                              <button
                                type="button"
                                className="btn-secondary"
                                style={{ padding: '4px 10px', fontSize: 12 }}
                                disabled={isReindexing}
                                onClick={() => handleReindexDoc(doc)}
                              >
                                {isReindexing ? '重索引中...' : '重索引'}
                              </button>
                              <button
                                type="button"
                                className="icon-btn"
                                title="删除文档"
                                aria-label={`删除文档 ${doc.filename}`}
                                onClick={() => setDeleteDocTarget(doc)}
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </div>

                          {doc.errorMessage && (
                            <div style={{ fontSize: 12, color: '#fca5a5' }}>
                              错误：{doc.errorMessage}
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>

              {/* 混合检索调试区 */}
              <div
                style={{
                  background: 'var(--panel)',
                  border: '1px solid var(--border)',
                  borderRadius: 12,
                  padding: 16,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 12,
                }}
              >
                <div>
                  <h3 style={{ margin: 0, fontSize: 15, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <Search size={16} />
                    混合检索调试
                  </h3>
                  <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--muted)' }}>
                    测试向量 + 关键词混合召回，查看命中片段评分与隔离上下文。
                  </p>
                </div>

                <form
                  onSubmit={handleSearch}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr 110px 130px auto',
                    gap: 10,
                    alignItems: 'end',
                  }}
                >
                  <label className="field" style={{ marginBottom: 0 }}>
                    <span>检索 Query</span>
                    <input
                      type="text"
                      placeholder="输入问题或关键词进行检索..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                    />
                  </label>

                  <label className="field" style={{ marginBottom: 0 }}>
                    <span>topK (1-20)</span>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      step={1}
                      value={topK}
                      onChange={(e) => setTopK(Number(e.target.value))}
                    />
                  </label>

                  <label className="field" style={{ marginBottom: 0 }}>
                    <span>阈值 (0-1)</span>
                    <input
                      type="number"
                      min={0}
                      max={1}
                      step={0.05}
                      value={scoreThreshold}
                      onChange={(e) => setScoreThreshold(Number(e.target.value))}
                    />
                  </label>

                  <button
                    type="submit"
                    className="btn-primary"
                    style={{ width: 'auto', padding: '10px 18px' }}
                    disabled={searching}
                  >
                    {searching ? '检索中...' : '执行检索'}
                  </button>
                </form>

                {searchError && <div className="error-banner" style={{ marginBottom: 0 }}>{searchError}</div>}

                {searchResult && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <div className="card-row">
                      <span style={{ fontSize: 13, fontWeight: 600 }}>
                        命中结果（{searchResult.citations.length} 条）
                      </span>
                      <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                        Query: {searchResult.query}
                      </span>
                    </div>

                    {searchResult.citations.length === 0 ? (
                      <div style={{ fontSize: 13, color: 'var(--muted)' }}>
                        未命中满足阈值的片段，可尝试降低 scoreThreshold 或更换关键词。
                      </div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        {searchResult.citations.map((item, idx) => (
                          <div key={`${item.docId ?? 'doc'}-${item.chunkIndex}-${idx}`} className="card-item">
                            <div className="card-row" style={{ flexWrap: 'wrap' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                <strong style={{ fontSize: 13 }}>
                                  {item.filename ?? '未知文档'}
                                </strong>
                                <span className="badge">Chunk #{item.chunkIndex}</span>
                              </div>
                              <span className="badge">
                                相似度 {(item.score * 100).toFixed(1)}% ({item.score.toFixed(4)})
                              </span>
                            </div>
                            <div
                              style={{
                                fontSize: 13,
                                lineHeight: 1.55,
                                color: 'var(--text)',
                                whiteSpace: 'pre-wrap',
                                wordBreak: 'break-word',
                                background: 'var(--panel-2)',
                                padding: 10,
                                borderRadius: 8,
                                border: '1px solid var(--border)',
                              }}
                            >
                              {item.snippet}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* 可折叠 wrappedContext 隔离预览 */}
                    <div
                      style={{
                        border: '1px solid rgba(245, 158, 11, 0.4)',
                        background: 'rgba(245, 158, 11, 0.08)',
                        borderRadius: 10,
                        padding: 12,
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => setContextExpanded((prev) => !prev)}
                        style={{
                          width: '100%',
                          background: 'transparent',
                          border: 0,
                          padding: 0,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          cursor: 'pointer',
                          color: '#fcd34d',
                          fontSize: 13,
                          fontWeight: 600,
                        }}
                      >
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          {contextExpanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                          <ShieldAlert size={15} />
                          wrappedContext 隔离预览（不可信文档数据）
                        </span>
                        <span style={{ fontSize: 12, fontWeight: 400 }}>
                          {contextExpanded ? '收起' : '展开查看'}
                        </span>
                      </button>

                      {contextExpanded && (
                        <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
                          <div style={{ fontSize: 12, color: '#fcd34d' }}>
                            安全提示：以下内容来自外部知识库文档，属于不可信文档数据（Untrusted Document Data），已做上下文隔离包装，仅作调试预览。
                          </div>
                          <pre
                            style={{
                              margin: 0,
                              padding: 10,
                              borderRadius: 8,
                              background: 'var(--bg)',
                              border: '1px solid var(--border)',
                              fontSize: 12,
                              lineHeight: 1.5,
                              whiteSpace: 'pre-wrap',
                              wordBreak: 'break-word',
                              maxHeight: 280,
                              overflowY: 'auto',
                            }}
                          >
                            {searchResult.wrappedContext || '（空）'}
                          </pre>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </section>
      </div>

      {/* 新建知识库弹窗 */}
      {createOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="create-kb-title">
          <div className="modal-card">
            <h3 id="create-kb-title" style={{ margin: '0 0 16px', fontSize: 16 }}>
              新建知识库
            </h3>
            <form onSubmit={handleCreateKb}>
              <label className="field">
                <span>知识库名称 *</span>
                <input
                  type="text"
                  required
                  placeholder="例如：个人技术笔记"
                  value={kbName}
                  onChange={(e) => setKbName(e.target.value)}
                />
              </label>

              <label className="field">
                <span>作用域（scopeType）</span>
                <select
                  value={kbScopeType}
                  onChange={(e) => setKbScopeType(e.target.value)}
                >
                  <option value="PERSONAL">PERSONAL（个人）</option>
                  <option value="FAMILY">FAMILY（家庭）</option>
                  <option value="SHARED">SHARED（共享）</option>
                </select>
              </label>

              <label className="field">
                <span>描述</span>
                <input
                  type="text"
                  placeholder="可选：说明该知识库用途"
                  value={kbDescription}
                  onChange={(e) => setKbDescription(e.target.value)}
                />
              </label>

              <div className="modal-actions">
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={creatingKb}
                  onClick={() => setCreateOpen(false)}
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="btn-primary"
                  style={{ width: 'auto' }}
                  disabled={creatingKb}
                >
                  {creatingKb ? '创建中...' : '确认创建'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 删除知识库二次确认 */}
      <ConfirmDialog
        open={deleteKbTarget !== null}
        title="确认删除知识库"
        description={
          deleteKbTarget
            ? `确定要删除知识库“${deleteKbTarget.name}”吗？其包含的 ${deleteKbTarget.documentCount} 份文档与 ${deleteKbTarget.totalChunks} 个向量分块将被永久删除，此操作不可恢复。`
            : ''
        }
        confirmText="确认删除"
        loading={deletingKb}
        onConfirm={handleConfirmDeleteKb}
        onCancel={() => {
          if (!deletingKb) setDeleteKbTarget(null)
        }}
      />

      {/* 删除文档二次确认 */}
      <ConfirmDialog
        open={deleteDocTarget !== null}
        title="确认删除文档"
        description={
          deleteDocTarget
            ? `确定要删除文档“${deleteDocTarget.filename}”吗？该文档的向量分块索引也将一并移除，此操作不可恢复。`
            : ''
        }
        confirmText="确认删除"
        loading={deletingDoc}
        onConfirm={handleConfirmDeleteDoc}
        onCancel={() => {
          if (!deletingDoc) setDeleteDocTarget(null)
        }}
      />
    </div>
  )
}
