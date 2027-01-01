import { useMemo } from 'react';
import { findKinship } from '../../lib/kinship';
import { treeLink, whatsAppUrl } from '../../lib/share';
import Button from '../ui/Button';
import PersonSearch from './PersonSearch';
import { BottomBar, PersonCard } from './parts';

const Arrow = () => <div aria-hidden="true" className="py-0.5 text-center text-sm text-gold-line">▼</div>;

function Chosen({ family, person, label, isMe, onClear, onPick }) {
  if (!person) return <PersonSearch family={family} onPick={onPick} label={label} placeholder="ابحث بالاسم" />;
  return (
    <div>
      <p className="mb-1 text-sm font-bold text-gold">{label}</p>
      <div className="flex min-h-12 items-center justify-between rounded-xl border border-line bg-white ps-4">
        <span className="font-bold">{family.shortName(person)}{isMe && ' (أنت)'}</span>
        <button type="button" onClick={onClear} className="min-h-12 rounded-xl px-4 text-gold underline">غيّر</button>
      </div>
    </div>
  );
}

/** Two lines coming down from the person both share. */
function SharedLine({ path, family, onOpen, roles }) {
  const top = path.up.at(-1);
  const mine = path.up.slice(0, -1).reverse();
  const theirs = path.down.slice(1);
  const column = (people, last) => (
    <div className="min-w-0">
      {people.map((p, i) => (
        <div key={p.id}>
          <Arrow />
          <PersonCard person={p} onOpen={onOpen} strong={i === people.length - 1} center note={i === people.length - 1 ? last : undefined} />
        </div>
      ))}
    </div>
  );
  return (
    <div className="mt-6">
      <div className="mx-auto w-[60%]">
        <PersonCard
          person={top}
          onOpen={onOpen}
          strong={!mine.length || !theirs.length}
          center
          note={!mine.length ? roles[0] : !theirs.length ? roles[1] : family.nameOf(top).slice(top.first_name.length).trim()}
        />
      </div>
      <div className={mine.length && theirs.length ? 'grid grid-cols-2 gap-3' : 'mx-auto w-[60%]'}>
        {mine.length > 0 && column(mine, roles[0])}
        {theirs.length > 0 && column(theirs, roles[1])}
      </div>
    </div>
  );
}

/** Through marriage: one step under another, each named from your side. */
function Steps({ steps, family, onOpen, roles }) {
  const [me] = steps;
  return (
    <div className="mx-auto mt-6 w-[60%]">
      {steps.map((p, i) => (
        <div key={p.id}>
          {i > 0 && <Arrow />}
          <PersonCard
            person={p}
            onOpen={onOpen}
            strong={i === 0 || i === steps.length - 1}
            center
            note={i === 0 ? roles[0] : i === steps.length - 1 ? roles[1] : roles[2] && findKinship(family, me, p)?.phrase}
          />
        </div>
      ))}
    </div>
  );
}

/** "How are we related?", with the answer big and ready to send. */
export default function KinshipView({ family, tree, a, b, me, onChange, onOpen }) {
  const kin = useMemo(() => (a && b ? findKinship(family, a, b) : null), [family, a, b]);
  const same = a && b && a.id === b.id;
  const aboutMe = !!me && a?.id === me.id;
  const answer = kin && (aboutMe ? kin.phrase : kin.about);
  const roles = [aboutMe ? 'أنت' : '', aboutMe ? kin?.phrase : '', aboutMe];
  const message = kin && `${family.nameOf(b)} ${kin.about}\n\n${tree.name}: ${treeLink(tree.slug)}`;

  return (
    <>
      <div className="mx-auto max-w-2xl px-4 pt-5 pb-32">
        <h1 className="mb-4 text-2xl font-bold">شلون تقربون لبعض؟</h1>
        <div className="grid gap-3 sm:grid-cols-2">
          <Chosen family={family} person={a} isMe={aboutMe} label="الشخص الأول" onPick={(p) => onChange(p, b)} onClear={() => onChange(null, b)} />
          <Chosen family={family} person={b} isMe={!!me && b?.id === me.id} label="الشخص الثاني" onPick={(p) => onChange(a, p)} onClear={() => onChange(a, null)} />
        </div>

        {kin && (
          <>
            <section aria-live="polite" className="mt-5 rounded-2xl border-2 border-gold-line bg-white p-5 text-center">
              <p className="text-muted">{b.hidden ? b.first_name : family.shortName(b)}</p>
              <p className="font-amiri text-4xl leading-relaxed font-bold text-gold">{answer}</p>
              {kin.detail && aboutMe && <p>{kin.detail}</p>}
            </section>
            {kin.path
              ? <SharedLine path={kin.path} family={family} onOpen={onOpen} roles={roles} />
              : <Steps steps={kin.steps} family={family} onOpen={onOpen} roles={roles} />}
          </>
        )}
        {same && <p className="mt-6 text-center text-lg">هذا نفس الشخص. اختر شخص ثاني.</p>}
        {a && b && !kin && !same && (
          <p className="mt-6 rounded-xl border border-line bg-white p-5 text-center">ما لقينا قرابة بينهم من المسجّل بالشجرة. يمكن ناقص أب أو أم أو زواج.</p>
        )}
      </div>

      {kin && (
        <BottomBar>
          <Button as="a" href={whatsAppUrl(message)} target="_blank" rel="noopener noreferrer">أرسل النتيجة بالواتساب</Button>
        </BottomBar>
      )}
    </>
  );
}
