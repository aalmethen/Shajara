import { useState } from 'react';
import { personsAPI, spousesAPI, errorText } from '../../api/client';
import { searchPeople } from '../../lib/arabic';
import Button from '../ui/Button';
import Field, { Choice, Notice } from '../ui/Field';
import Sheet from '../ui/Sheet';
import PersonSearch from './PersonSearch';

const TITLES = {
  child: (f, p) => `ولد أو بنت ${f.shortName(p)}`,
  spouse: (f, p) => `${p.gender === 'male' ? 'زوجة' : 'زوج'} ${f.shortName(p)}`,
  father: (f, p) => `أبو ${f.shortName(p)}`,
  mother: (f, p) => `أم ${f.shortName(p)}`,
};

function Details({ values, set, gender, children }) {
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <Field label="سنة الميلاد" inputMode="numeric" maxLength={10} placeholder="1958" value={values.birth_date} onChange={set('birth_date')} />
        {values.status === 'deceased' && (
          <Field label="سنة الوفاة" inputMode="numeric" maxLength={10} placeholder="2010" value={values.death_date} onChange={set('death_date')} />
        )}
      </div>
      <Choice
        label="الحالة"
        value={values.status}
        onChange={(status) => set('status')({ target: { value: status } })}
        options={[{ value: 'alive', label: gender === 'female' ? 'حية' : 'حي' }, { value: 'deceased', label: gender === 'female' ? 'متوفية' : 'متوفى' }]}
      />
      {children}
      <Field label="نبذة" multiline rows={3} maxLength={2000} value={values.bio} onChange={set('bio')} />
    </>
  );
}

const empty = { first_name: '', family_name: '', gender: 'male', birth_date: '', death_date: '', status: 'alive', bio: '' };

function useForm(start) {
  const [values, setValues] = useState(start);
  const set = (field) => (e) => setValues((v) => ({ ...v, [field]: e.target.value }));
  return [values, set, setValues];
}

const body = (values, fields) => Object.fromEntries(fields.map((f) => [f, values[f] === '' ? null : values[f]]));

/** Add a relative of `of`, or the tree's first person when there is no `of`. */
export function AddPerson({ tree, family, relation, of, partner, onDone, onClose }) {
  const partners = of ? family.marriagesOf(of).map((m) => m.spouse) : [];
  const isChild = relation === 'child';
  const fixedGender = { spouse: of?.gender === 'male' ? 'female' : 'male', father: 'male', mother: 'female' }[relation];
  const [values, set, setValues] = useForm({ ...empty, gender: isChild ? '' : fixedGender || 'male' });
  const [otherParent, setOtherParent] = useState(() => partner?.id ?? (partners.length === 1 ? partners[0].id : partners.length ? undefined : null));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState('');

  const gender = fixedGender || values.gender;
  // Cousins marry: offer people who are already in the tree instead of adding them twice.
  const taken = new Set([of?.id, ...partners.map((p) => p.id), ...(of ? family.childrenOf(of).map((c) => c.id) : []), of?.father_id, of?.mother_id]);
  const already = of && !isChild && values.first_name.trim().length > 1
    ? searchPeople(family.persons.filter((p) => p.gender === gender && !taken.has(p.id)), values.first_name, family.lineOf, 3)
    : [];

  const run = async (work, text) => {
    setBusy(true);
    setError('');
    try {
      const change = await work();
      await onDone({ ...change, text });
      return true;
    } catch (err) {
      setError(errorText(err));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const save = async (e, another) => {
    e.preventDefault();
    if (!values.first_name.trim()) return setError('اكتب الاسم');
    if (isChild && !values.gender) return setError('اختر ولد أو بنت');
    if (isChild && otherParent === undefined) return setError(of.gender === 'male' ? 'اختر الأم' : 'اختر الأب');

    const fields = ['first_name', 'gender', 'birth_date', 'status', 'death_date', 'bio'];
    if (values.family_name.trim() || !isChild) fields.push('family_name');
    const data = body(values, fields);
    if (relation === 'father' && !values.family_name.trim()) delete data.family_name; // takes the child's
    if (of) data.relation = { type: relation, of: of.id, ...(isChild ? { other_parent_id: otherParent } : {}) };

    const name = values.first_name.trim();
    const ok = await run(() => personsAPI.add(tree.id, data), `انضاف${gender === 'female' ? 'ت' : ''} ${name}`);
    if (!ok) return undefined;
    if (!another) return onClose();
    setAdded(name);
    setValues({ ...empty, gender: '' });
    return undefined;
  };

  const linkExisting = async (person) => {
    const ok = await run(
      () => (relation === 'spouse'
        ? spousesAPI.add(tree.id, { person_a_id: of.id, person_b_id: person.id })
        : personsAPI.edit(tree.id, of.id, { [`${relation}_id`]: person.id })),
      'انربطوا ببعض',
    );
    if (ok) onClose();
  };

  return (
    <Sheet title={of ? TITLES[relation](family, of) : 'أول شخص بالشجرة'} onClose={onClose}>
      <form onSubmit={save} className="space-y-4">
        <Notice>{error}</Notice>
        {added && <p role="status" className="rounded-xl bg-leaf/10 px-4 py-3 text-leaf">انضاف {added}. اكتب الثاني.</p>}
        {isChild && (
          <Choice label="ولد أو بنت؟" value={values.gender} onChange={(g) => setValues((v) => ({ ...v, gender: g }))} options={[{ value: 'male', label: 'ولد' }, { value: 'female', label: 'بنت' }]} />
        )}
        <div>
          <Field key={added} label="الاسم" value={values.first_name} onChange={set('first_name')} autoFocus autoComplete="off" maxLength={60} hint={of ? undefined : 'ابدأ بأكبر جد تعرفه'} />
          {already.length > 0 && (
            <div className="mt-2 rounded-xl border border-door bg-peach p-3">
              <p className="text-sm">موجود{gender === 'female' ? 'ة' : ''} بالشجرة؟ اختر الاسم بدل ما تضيفه مرتين:</p>
              {already.map((p) => (
                <button key={p.id} type="button" disabled={busy} onClick={() => linkExisting(p)} className="mt-2 min-h-11 w-full rounded-lg bg-white px-3 text-start font-bold">{family.nameOf(p, 2)}</button>
              ))}
            </div>
          )}
        </div>
        {isChild && partners.length > 0 && (
          <Choice
            label={of.gender === 'male' ? 'الأم' : 'الأب'}
            value={otherParent}
            onChange={setOtherParent}
            options={[...partners.map((p) => ({ value: p.id, label: p.first_name })), { value: null, label: of.gender === 'male' ? 'مو مسجّلة' : 'مو مسجّل' }]}
          />
        )}
        {!isChild && <Field label="اسم العائلة" value={values.family_name} onChange={set('family_name')} autoComplete="off" maxLength={60} placeholder={relation === 'father' ? family.familyNameOf(of) : ''} />}

        <details className="rounded-xl border-[1.5px] border-edge bg-white px-4">
          <summary className="min-h-12 content-center font-bold text-door">تفاصيل أكثر (اختياري)</summary>
          <div className="space-y-4 pb-4"><Details values={values} set={set} gender={gender} /></div>
        </details>

        <div className="flex flex-col gap-2">
          <Button type="submit" disabled={busy}>{busy ? 'نحفظ…' : 'حفظ'}</Button>
          {isChild && <Button look="outline" disabled={busy} onClick={(e) => save(e, true)}>حفظ وإضافة ثاني</Button>}
        </div>
      </form>
    </Sheet>
  );
}

function ParentField({ family, person, label, gender, value, onChange }) {
  const current = family.get(value);
  if (current) {
    return (
      <div>
        <p className="mb-1 text-sm font-bold text-door">{label}</p>
        <div className="flex min-h-12 items-center justify-between rounded-xl border-[1.5px] border-edge bg-white ps-4">
          <span>{family.nameOf(current, 1)}</span>
          <button type="button" onClick={() => onChange(null)} className="min-h-12 rounded-xl px-4 text-door underline">غيّر</button>
        </div>
      </div>
    );
  }
  return <PersonSearch family={family} label={label} placeholder="ابحث بالشجرة" filter={(p) => p.gender === gender && p.id !== person.id} onPick={(p) => onChange(p.id)} />;
}

export function EditPerson({ tree, family, person, onDone, onClose, onDelete }) {
  const start = {
    ...Object.fromEntries(Object.keys(empty).map((f) => [f, person[f] || empty[f]])),
    father_id: person.father_id || null,
    mother_id: person.mother_id || null,
  };
  const [values, set, setValues] = useForm(start);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const settled = family.childrenOf(person).length > 0 || family.marriagesOf(person).length > 0;

  const save = async (e) => {
    e.preventDefault();
    const changed = Object.keys(start).filter((f) => values[f] !== start[f]);
    if (!changed.length) return onClose();
    setBusy(true);
    setError('');
    try {
      const change = await personsAPI.edit(tree.id, person.id, body(values, changed));
      await onDone({ ...change, text: 'انحفظ التعديل' });
      onClose();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
    return undefined;
  };

  return (
    <Sheet title={`تعديل ${person.first_name}`} onClose={onClose}>
      <form onSubmit={save} className="space-y-4">
        <Notice>{error}</Notice>
        <Field label="الاسم" value={values.first_name} onChange={set('first_name')} autoComplete="off" maxLength={60} required />
        <Field label="اسم العائلة" value={values.family_name} onChange={set('family_name')} autoComplete="off" maxLength={60} placeholder={family.familyNameOf(person)} />
        {!settled && <Choice label="الجنس" value={values.gender} onChange={(gender) => setValues((v) => ({ ...v, gender }))} options={[{ value: 'male', label: 'ذكر' }, { value: 'female', label: 'أنثى' }]} />}
        <Details values={values} set={set} gender={values.gender}>
          <ParentField family={family} person={person} label="الأب" gender="male" value={values.father_id} onChange={(father_id) => setValues((v) => ({ ...v, father_id }))} />
          <ParentField family={family} person={person} label="الأم" gender="female" value={values.mother_id} onChange={(mother_id) => setValues((v) => ({ ...v, mother_id }))} />
        </Details>
        <Button type="submit" disabled={busy} className="w-full">{busy ? 'نحفظ…' : 'حفظ'}</Button>
        <Button look="remove" onClick={onDelete} className="w-full">حذف من الشجرة</Button>
      </form>
    </Sheet>
  );
}

