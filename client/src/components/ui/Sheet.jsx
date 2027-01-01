import { useEffect, useId, useRef } from 'react';

const FOCUSABLE = 'button:not(:disabled), input:not(:disabled), textarea, a[href], summary';

/** Slides over the page: from the bottom on a phone, in the middle on a computer. */
export default function Sheet({ title, onClose, children }) {
  const box = useRef(null);
  const close = useRef(onClose);
  const titleId = useId();
  useEffect(() => { close.current = onClose; });

  useEffect(() => {
    const before = document.activeElement;
    const inside = () => [...box.current.querySelectorAll(FOCUSABLE)];
    if (!box.current.contains(document.activeElement)) box.current.focus();

    const onKey = (e) => {
      if (e.key === 'Escape') close.current();
      if (e.key !== 'Tab') return;
      const all = inside();
      const edge = e.shiftKey ? all[0] : all.at(-1);
      if (document.activeElement === edge || !box.current.contains(document.activeElement)) {
        e.preventDefault();
        (e.shiftKey ? all.at(-1) : all[0])?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
      before?.focus?.();
    };
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/50 sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="flex max-h-[92dvh] w-full max-w-lg flex-col rounded-t-2xl bg-page outline-none sm:rounded-2xl"
      >
        <div className="flex items-center justify-between gap-3 border-b border-hair px-5 py-3">
          <h2 id={titleId} className="font-title text-[1.375rem] font-bold text-door">{title}</h2>
          <button type="button" onClick={onClose} className="min-h-11 rounded-lg px-3 font-bold text-door hover:bg-peach">إغلاق</button>
        </div>
        <div className="overflow-y-auto px-5 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">{children}</div>
      </div>
    </div>
  );
}
