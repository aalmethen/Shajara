import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { generationCount, peopleCount } from '../../lib/words';
import Door from '../ui/Door';
import PersonSearch from './PersonSearch';
import { Icon } from './Tabs';

export function MoreMenu({ items }) {
  const [open, setOpen] = useState(false);
  const menu = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (e.key === 'Escape' || (e.type === 'pointerdown' && !menu.current.contains(e.target))) setOpen(false); };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', close); };
  }, [open]);

  if (!items.length) return null;
  return (
    <div ref={menu} className="relative">
      <button type="button" aria-expanded={open} aria-label="المزيد" onClick={() => setOpen(!open)} className="min-h-11 min-w-11 rounded-lg text-2xl leading-none font-bold text-white">⋮</button>
      {open && (
        <ul className="absolute end-0 top-full z-40 mt-1 w-60 overflow-hidden rounded-btn border-[1.5px] border-edge bg-white text-start text-ink shadow-lg">
          {items.map((item) => (
            <li key={item.label} className="border-b border-hair last:border-0">
              {item.to
                ? <Link to={item.to} className="block px-4 py-3 hover:bg-peach">{item.label}</Link>
                : <button type="button" onClick={() => { setOpen(false); item.onClick(); }} className="block w-full px-4 py-3 text-start hover:bg-peach">{item.label}</button>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** `compact` leaves the word out on the narrowest phones, where it would run into the door. */
export const SearchButton = ({ onClick, compact }) => (
  <button type="button" onClick={onClick} className="flex min-h-11 items-center gap-2 rounded-xl bg-white px-4 font-bold text-door">
    <Icon name="search" /><span className={compact ? 'max-[24rem]:sr-only' : undefined}>ابحث</span>
  </button>
);

/** `phone` is false on the two pages that have a tall top of their own on a phone. */
export default function TreeHeader({ tree, family, me, items, tabs, phone, onPick, onHome, onSearch }) {
  return (
    <header className={`on-door sticky top-0 z-30 bg-door text-white ${phone ? '' : 'hidden lg:block'}`}>
      <div className="mx-auto flex min-h-16 max-w-2xl items-center justify-between gap-2 px-4 lg:min-h-20 lg:max-w-[75rem] lg:gap-4">
        <button type="button" onClick={onHome} aria-label={`${tree.name}، صفحة العائلة`} className="flex min-h-11 min-w-0 items-center gap-4 rounded-lg text-start">
          <Door className="hidden size-[3.25rem] lg:block" />
          <span className="min-w-0">
            <span className="block truncate font-title text-[1.3125rem] leading-normal font-bold lg:text-2xl">{tree.name}</span>
            <span className="block truncate text-sm text-peach">{peopleCount(family.persons.length)} · {generationCount(family.generations())}</span>
          </span>
        </button>
        {tabs}
        <div className="flex shrink-0 items-center gap-1">
          <div className="hidden w-48 lg:block xl:w-64">
            <PersonSearch family={family} me={me} onPick={onPick} label="ابحث بالشجرة" hideLabel placeholder="الاسم، أو «زوجة أحمد»" dark />
          </div>
          {onSearch && <div className="lg:hidden"><SearchButton onClick={onSearch} /></div>}
          <MoreMenu items={items} />
        </div>
      </div>
      <div className="studs" />
    </header>
  );
}
