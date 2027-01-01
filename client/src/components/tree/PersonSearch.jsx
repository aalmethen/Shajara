import { useId, useMemo, useState } from 'react';
import { findKinship } from '../../lib/kinship';
import { connections, searchFamily } from '../../lib/relations';
import { lifeText } from '../../lib/words';

function KinTag({ family, me, person }) {
  const phrase = me.id === person.id ? 'أنت' : findKinship(family, me, person)?.phrase;
  return phrase ? <span className="shrink-0 rounded-full bg-sand px-2.5 text-sm font-bold text-gold-dark">{phrase}</span> : null;
}

/** Type a name or a relation, tap the person. `filter` narrows who can be chosen; `me` adds how each is related to you. */
export default function PersonSearch({ family, onPick, label, hideLabel, placeholder = 'اكتب الاسم', filter, me, autoFocus, dark }) {
  const id = useId();
  const [query, setQuery] = useState('');
  const pool = filter ? family.persons.filter(filter) : family.persons;
  const found = searchFamily(family, pool, query);
  const searching = !!query.trim();
  const howConnected = useMemo(() => (searching ? connections(family, family.rootId) : null), [family, searching]);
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
      {searching && (
        <div className="absolute inset-x-0 top-full z-30 mt-1 max-h-[55dvh] overflow-y-auto rounded-xl border border-line bg-white text-ink shadow-lg">
          {found.length ? (
            <ul>
              {found.map((p) => (
                <li key={p.id} className="border-b border-line last:border-0">
                  <button type="button" onClick={() => pick(p)} className="block min-h-12 w-full px-4 py-2 text-start hover:bg-sand">
                    <span className="flex items-start justify-between gap-2">
                      <span className="font-bold">{family.nameOf(p, 2)}</span>
                      {me && <KinTag family={family} me={me} person={p} />}
                    </span>
                    <span className="block text-sm text-gold">{howConnected(p)}</span>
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
