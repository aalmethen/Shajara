import { useId, useMemo, useState } from 'react';
import { findKinship } from '../../lib/kinship';
import { connections, searchFamily } from '../../lib/relations';
import { lifeText } from '../../lib/words';

function KinTag({ family, me, person }) {
  const phrase = me.id === person.id ? 'أنت' : findKinship(family, me, person)?.phrase;
  return phrase ? <span className="shrink-0 rounded-full bg-peach px-3 py-0.5 text-sm font-bold text-door">{phrase}</span> : null;
}

/**
 * Type a name or a relation, tap the person. `filter` narrows who can be chosen; `me` adds how each is related to you.
 * `dark`: in the header, where the field is narrower than the names it finds. `page`: the search is the whole screen, so the names found sit under the field instead of over what follows.
 */
export default function PersonSearch({ family, onPick, label, hideLabel, placeholder = 'اكتب الاسم', filter, me, autoFocus, dark, page }) {
  const id = useId();
  const [query, setQuery] = useState('');
  const pool = filter ? family.persons.filter(filter) : family.persons;
  const found = searchFamily(family, pool, query);
  const searching = !!query.trim();
  const howConnected = useMemo(() => (searching ? connections(family, family.rootId) : null), [family, searching]);
  const pick = (person) => { setQuery(''); onPick(person); };
  const edge = page ? 'border-2 border-door' : dark ? 'border border-white' : 'border-[1.5px] border-edge';

  return (
    <div className="relative">
      <label htmlFor={id} className={hideLabel ? 'sr-only' : 'mb-1 block text-sm font-bold text-door'}>{label}</label>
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
        className={`min-h-[3.25rem] w-full rounded-xl bg-white px-3.5 text-base text-ink placeholder:text-muted ${edge}`}
      />
      {searching && (
        <div className={`rounded-2xl border-[1.5px] border-edge bg-white text-start text-ink ${page ? 'mt-2.5' : `absolute top-full z-30 mt-1 max-h-[55dvh] overflow-y-auto shadow-lg ${dark ? 'end-0 w-96' : 'inset-x-0'}`}`}>
          {found.length ? (
            <ul>
              {found.map((p) => (
                <li key={p.id} className="border-b border-hair last:border-0">
                  <button type="button" onClick={() => pick(p)} className="block min-h-12 w-full rounded-2xl px-4 py-2 text-start hover:bg-peach">
                    <span className="flex items-start justify-between gap-2">
                      <span className="text-[1.0625rem] font-bold">{family.nameOf(p, 2)}</span>
                      {me && <KinTag family={family} me={me} person={p} />}
                    </span>
                    <span className="block text-sm text-door">{howConnected(p)}</span>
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
