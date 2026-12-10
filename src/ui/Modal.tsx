import { useEffect, useRef, type ReactNode } from 'react'
import { Icon } from './Art.tsx'

export function Modal({ title, onClose, children, className = '' }: {
  title: string; onClose?: () => void; children: ReactNode; className?: string
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const target = dialog.current
    if (target && !target.open) target.showModal()
    return () => { if (target?.open) target.close() }
  }, [])
  return <dialog ref={dialog} className={`modal ${className}`} aria-label={title}
    onCancel={event => { event.preventDefault(); onClose?.() }}
    onMouseDown={event => { if (event.target === event.currentTarget) onClose?.() }}>
    <div className="modal-inner">
      <header className="section-header">
        <h2>{title}</h2>
        {onClose && <button className="icon-button" type="button" onClick={onClose} aria-label="关闭"><Icon name="x"/></button>}
      </header>
      {children}
    </div>
  </dialog>
}
