import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

interface ModalDialogProps {
  open: boolean;
  onClose?: () => void;
  title: string;
  allowLightDismiss?: boolean;
  hideCloseButton?: boolean;
  maxWidthClass?: string;
  children: ReactNode;
}

/**
 * Dialog modale accessibile costruito su <dialog> nativo + showModal()
 * secondo le linee guida Modern Web Guidance (top-layer, focus management nativo,
 * fallback pointerdown/pointerup per Safari su closedby="any").
 */
export function ModalDialog({
  open,
  onClose,
  title,
  allowLightDismiss = true,
  hideCloseButton = false,
  maxWidthClass = 'max-w-lg',
  children,
}: ModalDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;

    if (open && !el.open) {
      el.showModal();
    } else if (!open && el.open) {
      el.close();
    }
  }, [open]);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;

    const handleClose = () => {
      el.returnValue = '';
      onClose?.();
    };

    const handleCancel = (e: Event) => {
      if (!allowLightDismiss && hideCloseButton) {
        e.preventDefault();
      }
    };

    el.addEventListener('close', handleClose);
    el.addEventListener('cancel', handleCancel);
    return () => {
      el.removeEventListener('close', handleClose);
      el.removeEventListener('cancel', handleCancel);
    };
  }, [allowLightDismiss, hideCloseButton, onClose]);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el || !allowLightDismiss) return;
    if ('closedBy' in HTMLDialogElement.prototype) return;

    // Fallback Safari/WebView: chiude solo se pointerdown e pointerup avvengono entrambi fuori dal box
    const isOutside = (e: PointerEvent) => {
      const rect = el.getBoundingClientRect();
      return (
        e.clientX < rect.left ||
        e.clientX > rect.right ||
        e.clientY < rect.top ||
        e.clientY > rect.bottom
      );
    };

    let pressedOutside = false;
    const onPointerDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e) && el.open) {
        el.close();
      }
      pressedOutside = false;
    };

    el.addEventListener('pointerdown', onPointerDown);
    el.addEventListener('pointerup', onPointerUp);
    return () => {
      el.removeEventListener('pointerdown', onPointerDown);
      el.removeEventListener('pointerup', onPointerUp);
    };
  }, [allowLightDismiss]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className={`w-full ${maxWidthClass} rounded-3xl bg-white text-pikala-navy shadow-2xl overflow-hidden`}
      {...({ closedby: allowLightDismiss ? 'any' : 'none' } as Record<string, string>)}
    >
      <div className="flex items-center justify-between gap-3 bg-pikala-yellow px-5 py-3.5 border-b border-pikala-navy/10">
        <h1 id={titleId} className="text-lg font-extrabold tracking-tight text-pikala-navy">
          {title}
        </h1>
        {!hideCloseButton && onClose && (
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="Chiudi finestra"
            className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl bg-white/80 text-pikala-navy hover:bg-white transition"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>
      <div className="overflow-y-auto p-5">{children}</div>
    </dialog>
  );
}
