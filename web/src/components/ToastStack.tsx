import { AlertCircle, CheckCircle2, Info } from 'lucide-react'

export interface ToastItem {
  id: number
  kind: 'success' | 'error' | 'info'
  text: string
}

interface ToastStackProps {
  toasts: ToastItem[]
}

export function ToastStack({ toasts }: ToastStackProps) {
  if (toasts.length === 0) return null
  return (
    <div className="toast-stack" aria-live="polite" aria-atomic="false">
      {toasts.map((t) => (
        <div key={t.id} className={`toast-item toast-${t.kind}`}>
          {t.kind === 'error' ? (
            <AlertCircle size={15} />
          ) : t.kind === 'success' ? (
            <CheckCircle2 size={15} />
          ) : (
            <Info size={15} />
          )}
          <span>{t.text}</span>
        </div>
      ))}
    </div>
  )
}
