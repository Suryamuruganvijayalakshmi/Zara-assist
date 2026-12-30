import { useEffect, useRef } from 'react';
import { ShieldAlert } from 'lucide-react';
import type { PendingConfirmation } from '../types/assistant';

interface ConfirmDialogProps {
  confirmation: PendingConfirmation | null;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({ confirmation, onConfirm, onCancel }: ConfirmDialogProps) {
  const cancelRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!confirmation) return;
    cancelRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmation, onCancel]);

  if (!confirmation) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="zara-confirm-title"
      aria-describedby="zara-confirm-desc"
      onClick={onCancel}
    >
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <h3 id="zara-confirm-title" style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
          <ShieldAlert size={20} color={confirmation.danger ? 'var(--danger)' : 'var(--warning)'} />
          {confirmation.title}
        </h3>
        <p id="zara-confirm-desc">{confirmation.description}</p>
        {confirmation.details ? <div className="modal-detail">{confirmation.details}</div> : null}
        <div className="modal-actions">
          <button ref={cancelRef} type="button" className="btn" onClick={onCancel}>
            Cancel
          </button>
          <button
            type="button"
            className={`btn ${confirmation.danger ? 'btn-danger' : 'btn-primary'}`}
            onClick={onConfirm}
          >
            {confirmation.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
