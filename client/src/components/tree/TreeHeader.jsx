import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { generationCount, peopleCount } from '../../lib/words';
import PersonSearch from './PersonSearch';

export default function TreeHeader({ tree, family, view, items, onPick, onView }) {
  const [open, setOpen] = useState(false);
  const menu = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (e.key === 'Escape' || (e.type === 'pointerdown' && !menu.current.contains(e.target))) setOpen(false); };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', close); };
  }, [open]);

  return (
    <header className="sticky top-0 z-30 bg-ink text-white">
      <div className="mx-auto max-w-2xl px-4 pt-3 pb-3">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-lg leading-tight font-bold">{tree.name}</p>
            <p className="text-sm text-[#e3cf9b]">{peopleCount(family.persons.length)} · {generationCount(family.generations())}</p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button type="button" onClick={() => onView(view === 'person' ? 'tree' : 'person')} className="min-h-11 rounded-lg px-3 font-bold whitespace-nowrap text-[#e3cf9b]">
              {view === 'person' ? 'الشجرة كاملة' : 'رجوع'}
            </button>
            {items.length > 0 && (
              <div ref={menu} className="relative">
                <button type="button" aria-expanded={open} aria-label="المزيد" onClick={() => setOpen(!open)} className="min-h-11 min-w-11 rounded-lg text-2xl leading-none">⋮</button>
                {open && (
                  <ul className="absolute end-0 top-full z-40 mt-1 w-60 overflow-hidden rounded-xl border border-line bg-white text-ink shadow-lg">
                    {items.map((item) => (
                      <li key={item.label} className="border-b border-line last:border-0">
                        {item.to
                          ? <Link to={item.to} className="block px-4 py-3 hover:bg-sand">{item.label}</Link>
                          : <button type="button" onClick={() => { setOpen(false); item.onClick(); }} className="block w-full px-4 py-3 text-start hover:bg-sand">{item.label}</button>}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        </div>
        <div className="mt-2">
          <PersonSearch family={family} onPick={onPick} label="ابحث بالشجرة" hideLabel placeholder="اكتب اسمك أو اسم أي قريب" dark />
        </div>
      </div>
    </header>
  );
}
