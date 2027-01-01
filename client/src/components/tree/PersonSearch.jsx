import { useId, useState } from 'react';
import { searchPeople } from '../../lib/arabic';
import { lifeText } from '../../lib/words';

/** Type a name, tap the person. `filter` narrows who can be chosen. */
export default function PersonSearch({ family, onPick, label, hideLabel, placeholder = 'اكتب الاسم', filter, autoFocus, dark }) {
  const id = useId();
  const [query, setQuery] = useState('');
  const pool = filter ? family.persons.filter(filter) : family.persons;
  const found = searchPeople(pool, query, family.lineOf);
  const pick = (person) => { setQuery(''); onPick(person); };

  return (
    <div className="relative">
      <label htmlFor={id} className={hideLabel ? 'sr-only' : 'mb-1 block text-sm font-bold text-gold'}>{label}</label>
      <input
        id={id}
        type="search"
        autoComplete="off"
        autoFocus={autoFocus}
        value={query}
        placeholder={placeholder}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); if (found[0]) pick(found[0]); }
          if (e.key === 'Escape' && query) { e.stopPropagation(); setQuery(''); }
        }}
        className={`min-h-12 w-full rounded-xl border bg-white px-4 text-base text-ink placeholder:text-muted ${dark ? 'border-white' : 'border-line'}`}
      />
      {query.trim() && (
        <div className="absolute inset-x-0 top-full z-30 mt-1 max-h-[55dvh] overflow-y-auto rounded-xl border border-line bg-white text-ink shadow-lg">
          {found.length ? (
            <ul>
              {found.map((p) => (
                <li key={p.id} className="border-b border-line last:border-0">
                  <button type="button" onClick={() => pick(p)} className="block min-h-12 w-full px-4 py-2 text-start hover:bg-sand">
                    <span className="block font-bold">{family.nameOf(p, 2)}</span>
                    {lifeText(p) && <span className="block text-sm text-muted">{lifeText(p)}</span>}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-4 py-3 text-muted">ما لقينا أحد بهذا الاسم. جرّب الاسم الأول بس.</p>
          )}
        </div>
      )}
    </div>
  );
}
