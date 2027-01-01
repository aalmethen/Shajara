import { useEffect, useState } from 'react';
import Button from './Button';
import Door from './Door';

const STUDS = 13;
const STUD_MS = 4500; // the last one lights at about a minute, the longest the server usually sleeps

/** The wait. `name` can come from a link anyone could have written, so it is only ever plain text. */
export function Loading({ name, text = 'نفتح لك الشجرة', onRetry }) {
  const [since, setSince] = useState(() => Date.now());
  const [waited, setWaited] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setWaited(Date.now() - since), 500);
    return () => clearInterval(timer);
  }, [since]);

  const lit = Math.min(STUDS, 1 + Math.floor(waited / STUD_MS));
  const long = waited > 75000;
  return (
    <div className="on-door flex min-h-dvh flex-col items-center justify-center bg-door px-6 pb-16 text-center text-white">
      <Door className="size-30" />
      <p className={`mt-4 max-w-full font-title leading-relaxed font-bold break-words ${name?.length > 17 ? 'text-[2rem]' : 'text-[2.625rem]'}`}>{name || 'شجرة العائلة'}</p>
      <div role="status">
        <p className="text-lg font-bold text-glow">{text}</p>
        {waited > 4000 && <p className="text-peach">{long ? 'طوّلت شوي. خلك معنا، أو جرّب مرة ثانية' : 'أول فتحة اليوم تاخذ لين دقيقة'}</p>}
      </div>
      <div aria-hidden="true" className="mt-6 flex gap-1.5 rounded-[20px] min-[23rem]:gap-[11px] bg-door-dark px-4 py-3.5">
        {Array.from({ length: STUDS }, (_, i) => (
          <span key={i} className={`size-3 shrink-0 rounded-full transition-colors duration-500 ${i < lit ? 'bg-lamp' : 'bg-[#3c6a6d]'}`} />
        ))}
      </div>
      {long && onRetry && <Button look="light" className="mt-6" onClick={() => { setSince(Date.now()); setWaited(0); onRetry(); }}>جرّب مرة ثانية</Button>}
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
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--tabs)+1rem)] z-40 flex justify-center px-4">
      {toast && (
        <div className="on-door pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-btn bg-ink py-2 ps-4 pe-2 text-white shadow-lg">
          <span className="flex-1">{toast.text}</span>
          {toast.changeId && (
            <button type="button" onClick={onUndo} className="min-h-11 rounded-lg px-4 font-bold text-glow">تراجع</button>
          )}
          <button type="button" onClick={onClose} aria-label="إغلاق" className="min-h-11 min-w-11 rounded-lg text-xl">×</button>
        </div>
      )}
    </div>
  );
}
