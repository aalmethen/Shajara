import { useEffect, useState } from 'react';

export function Loading() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 4000);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div role="status" className="flex min-h-dvh flex-col items-center justify-center gap-2 px-6 text-center">
      <p className="text-lg font-bold">نفتح الشجرة…</p>
      {slow && <p className="text-muted">أول فتحة ممكن تاخذ دقيقة. خلك معنا.</p>}
    </div>
  );
}

/** Says what just happened, with a way back. */
export function Toast({ toast, onUndo, onClose }) {
  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(onClose, 12000);
    return () => clearTimeout(timer);
  }, [toast, onClose]);

  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-24 z-40 flex justify-center px-4">
      {toast && (
        <div className="pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-xl bg-ink py-2 ps-4 pe-2 text-white shadow-lg">
          <span className="flex-1">{toast.text}</span>
          {toast.changeId && (
            <button type="button" onClick={onUndo} className="min-h-11 rounded-lg px-4 font-bold text-[#f0d48a]">تراجع</button>
          )}
          <button type="button" onClick={onClose} aria-label="إغلاق" className="min-h-11 min-w-11 rounded-lg text-xl">×</button>
        </div>
      )}
    </div>
  );
}
