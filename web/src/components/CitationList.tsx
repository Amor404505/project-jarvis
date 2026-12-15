import { useState } from 'react'
import { BookOpen, ChevronDown, ChevronUp, ShieldAlert } from 'lucide-react'
import type { KnowledgeCitationView } from '../types'

interface CitationListProps {
  citations: KnowledgeCitationView[]
}

export function CitationList({ citations }: CitationListProps) {
  const [expandedIndex, setExpandedIndex] = useState<number | null>(null)

  if (!citations || citations.length === 0) {
    return null
  }

  const activeCitation = expandedIndex !== null ? citations[expandedIndex] ?? null : null

  return (
    <div className="citation-block">
      <div className="citation-pills" role="list" aria-label="知识库引用角标">
        <span className="citation-label">
          <BookOpen size={12} />
          <span>知识库引用：</span>
        </span>
        {citations.map((c, idx) => {
          const isOpen = expandedIndex === idx
          const scorePct = Math.round(Math.max(0, Math.min(1, c.score)) * 100)
          return (
            <button
              key={`${c.docId ?? 'doc'}-${c.chunkIndex}-${idx}`}
              type="button"
              className={`citation-pill ${isOpen ? 'active' : ''}`}
              onClick={() => setExpandedIndex(isOpen ? null : idx)}
              title={`点击查看来源片段：${c.filename || '未命名文档'}`}
            >
              <span>
                [{idx + 1}] {c.filename || '文档'} · 片段#{c.chunkIndex} ({scorePct}%)
              </span>
              {isOpen ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
            </button>
          )
        })}
      </div>

      {activeCitation && (
        <div className="citation-detail">
          <div className="citation-detail-head">
            <div className="citation-detail-meta">
              <strong>
                [{expandedIndex! + 1}] {activeCitation.filename || '未知文档'}
              </strong>
              {activeCitation.kbName && <span className="badge">{activeCitation.kbName}</span>}
              <span className="badge">片段 #{activeCitation.chunkIndex}</span>
              <span className="badge">相关度 {activeCitation.score.toFixed(3)}</span>
            </div>
            <span className="citation-untrusted-tag">
              <ShieldAlert size={12} />
              <span>知识库检索片段（不可信数据，仅供参考）</span>
            </span>
          </div>
          <pre className="citation-snippet">{activeCitation.snippet}</pre>
        </div>
      )}
    </div>
  )
}
