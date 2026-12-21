'use client';

import { LoaderCircle, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface ConfirmButtonProps {
  children: ReactNode;
  confirmLabel?: string;
  onConfirm: () => Promise<boolean | void> | boolean | void;
  className?: string;
  confirmClassName?: string;
  disabled?: boolean;
  title?: string;
}

/**
 * A two-step action: the first click reveals an explicit confirm and cancel pair.
 * Used anywhere the user is about to remove saved data, so a single stray click can't do it.
 */
export function ConfirmButton({
  children,
  confirmLabel = 'Yes, remove it',
  onConfirm,
  className,
  confirmClassName,
  disabled = false,
  title,
}: ConfirmButtonProps) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const promptId = useId();

  useEffect(() => {
    if (confirming) confirmRef.current?.focus();
  }, [confirming]);

  useEffect(() => {
    if (!confirming) return;
    function onPointerDown(event: PointerEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setConfirming(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setConfirming(false);
    }
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [confirming]);

  async function handleConfirm() {
    if (busy) return;
    setBusy(true);
    try {
      const result = await onConfirm();
      if (result !== false) setConfirming(false);
    } catch {
      // The caller surfaces the error next to the affected section.
    } finally {
      setBusy(false);
    }
  }

  return (
    <div ref={rootRef} className="relative inline-flex flex-wrap items-center gap-2" title={title}>
      {confirming ? (
        <>
          <span id={promptId} className="sr-only">
            Confirm this action or cancel.
          </span>
          <button
            ref={confirmRef}
            type="button"
            onClick={() => void handleConfirm()}
            disabled={disabled || busy}
            aria-describedby={promptId}
            className={cn('btn min-h-[36px] px-3.5 text-[13px]', confirmClassName ?? 'btn-accent')}
          >
            {busy ? <LoaderCircle size={14} className="animate-spin" aria-hidden /> : null}
            {confirmLabel}
          </button>
          <button
            type="button"
            onClick={() => setConfirming(false)}
            disabled={busy}
            aria-label="Cancel"
            className="btn btn-ghost min-h-[36px] px-2.5 text-[13px]"
          >
            <X size={14} strokeWidth={1.75} aria-hidden />
            Cancel
          </button>
        </>
      ) : (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          disabled={disabled}
          className={cn('btn min-h-[36px] px-3.5 text-[13px]', className ?? 'btn-secondary')}
        >
          {children}
        </button>
      )}
    </div>
  );
}
