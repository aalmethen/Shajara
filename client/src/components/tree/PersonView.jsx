import { useMemo } from 'react';
import { findKinship } from '../../lib/kinship';
import { kidsText, lifeText, their } from '../../lib/words';
import Button from '../ui/Button';
import { AddTile, BottomBar, Grid, PersonCard, Section } from './parts';

const ENDED = { divorced: 'مطلقين', widowed: 'أرمل' };

/** One person in the middle of their family: parents above, children and siblings below. */
export default function PersonView({ family, person, me, canEdit, onOpen, onAdd, onEdit, onMarriage, onKinship, onSetMe, onShare }) {
  const father = family.father(person);
  const mother = family.mother(person);
  const siblings = family.siblingsOf(person);
  const homes = family.householdsOf(person);
  const isMan = person.gender === 'male';
  const isMe = me?.id === person.id;
  const kin = useMemo(() => (me && !isMe ? findKinship(family, me, person) : null), [family, me, person, isMe]);
  const canBeMe = !isMe && !person.hidden && person.status !== 'deceased';
  const nasab = family.nasabOf(person);

  const kidsNote = (p) => kidsText(p, family.childrenOf(p)) || (p.status === 'deceased' ? lifeText(p).split(' · ')[0] : '');
  const halves = new Set(siblings.map((s) => s.mother_id)).size > 1 || siblings.some((s) => s.mother_id !== person.mother_id);
  const siblingNote = (s) => {
    const from = halves && s.father_id === person.father_id ? family.mother(s) : null;
    return [from && !from.hidden && `من ${from.first_name}`, kidsNote(s)].filter(Boolean).join(' · ');
  };

  const kidsTitle = (home) => {
    const kids = `عيال${their(person)}`;
    if (home.partner) return home.children.length ? `${kids} من` : isMan ? 'زوجته' : 'زوجها';
    return homes.length > 1 ? `${kids} (${isMan ? 'الأم' : 'الأب'} غير مسجّل${isMan ? 'ة' : ''})` : kids;
  };

  return (
    <>
      <div className="mx-auto max-w-2xl px-4 pt-4 pb-32">
        {(father || mother || canEdit) && (
          <div className="mb-2 grid grid-cols-2 gap-2">
            {father ? <PersonCard person={father} note="▲ الأب" onOpen={onOpen} /> : canEdit ? <AddTile onClick={() => onAdd('father')}>+ أضف الأب</AddTile> : <span />}
            {mother ? <PersonCard person={mother} note="▲ الأم" onOpen={onOpen} /> : canEdit ? <AddTile onClick={() => onAdd('mother')}>+ أضف الأم</AddTile> : <span />}
          </div>
        )}

        <article className="rounded-2xl border-2 border-gold-line bg-white p-5">
          <div className="flex items-start justify-between gap-3">
            <h1 className="text-2xl font-bold">{family.shortName(person)}</h1>
            {isMe && <span className="shrink-0 rounded-full bg-sand px-3 py-1 text-sm font-bold text-gold-dark">أنت</span>}
            {kin && (
              <button type="button" onClick={onKinship} className="min-h-11 shrink-0 rounded-full bg-sand px-4 font-bold text-gold-dark hover:bg-line">{kin.phrase}</button>
            )}
          </div>
          {nasab !== family.shortName(person) && <p className="mt-1 font-amiri text-xl leading-loose">{nasab}</p>}
          {lifeText(person) && <p className="text-muted">{lifeText(person)}</p>}
          {person.bio && <p className="mt-3 border-t border-line pt-3 whitespace-pre-line">{person.bio}</p>}
          {(canEdit || canBeMe) && (
            <div className="mt-3 -mb-2 flex flex-wrap gap-x-2 border-t border-line pt-2">
              {canEdit && <Button look="plain" onClick={onEdit}>تعديل</Button>}
              {canBeMe && <Button look="plain" onClick={onSetMe}>هذا أنا</Button>}
            </div>
          )}
        </article>

        {homes.map((home, i) => (
          <Section
            key={home.partner?.id || `none-${i}`}
            title={(
              <span className="flex flex-wrap items-center gap-x-2">
                {kidsTitle(home)}
                {home.partner && (
                  <button type="button" onClick={() => onOpen(home.partner)} className="min-h-11 rounded-lg px-1 text-ink underline decoration-gold-line underline-offset-4">
                    {home.partner.hidden ? home.partner.first_name : family.nameOf(home.partner, 0)}
                  </button>
                )}
                {ENDED[home.marriage?.status] && <span className="text-sm font-normal text-muted">({ENDED[home.marriage.status]})</span>}
                {canEdit && home.marriage && (
                  <button type="button" onClick={() => onMarriage(home.marriage)} className="ms-auto min-h-11 rounded-lg px-2 text-sm font-normal text-gold underline">الزواج</button>
                )}
              </span>
            )}
          >
            <Grid>
              {home.children.map((c) => <PersonCard key={c.id} person={c} note={kidsNote(c)} onOpen={onOpen} />)}
              {canEdit && <AddTile onClick={() => onAdd('child', home.partner)}>+ ولد أو بنت</AddTile>}
            </Grid>
          </Section>
        ))}

        {canEdit && (
          <div className="mt-6">
            <Grid>
              {!homes.length && <AddTile onClick={() => onAdd('child')}>+ ولد أو بنت</AddTile>}
              <AddTile onClick={() => onAdd('spouse')}>{isMan ? '+ زوجة' : '+ زوج'}</AddTile>
            </Grid>
          </div>
        )}

        {siblings.length > 0 && (
          <Section title={`إخوان${their(person)} وخوات${their(person)}`}>
            <Grid>
              {siblings.map((s) => <PersonCard key={s.id} person={s} note={siblingNote(s)} onOpen={onOpen} />)}
            </Grid>
          </Section>
        )}
      </div>

      <BottomBar>
        <Button onClick={onKinship}>{isMe ? 'شلون القرابة؟' : isMan ? 'شلون يقرب لي؟' : 'شلون تقرب لي؟'}</Button>
        <Button look="outline" onClick={onShare}>مشاركة</Button>
      </BottomBar>
    </>
  );
}
