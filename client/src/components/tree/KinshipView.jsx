import { treeLink, whatsAppUrl } from '../../lib/share';
import { findKinship } from '../../lib/kinship';
import Button from '../ui/Button';
import PersonSearch from './PersonSearch';
import { PAGE, PageTitle, PersonCard } from './parts';

const Line = ({ className = 'h-5' }) => <div aria-hidden="true" className={`mx-auto w-0.5 bg-door ${className}`} />;

function Chosen({ family, person, label, isMe, onClear, onPick }) {
  if (!person) return <PersonSearch family={family} onPick={onPick} label={label} placeholder="ابحث بالاسم" />;
  return (
    <div>
      <p className="mb-1 text-sm font-bold text-door">{label}</p>
      <div className="flex min-h-[3.25rem] items-center justify-between rounded-xl border-[1.5px] border-edge bg-white ps-4">
        <span className="font-bold">{family.shortName(person)}{isMe && ' (أنت)'}</span>
        <button type="button" onClick={onClear} className="min-h-12 rounded-xl px-4 font-bold text-door underline">غيّر</button>
      </div>
    </div>
  );
}

/** "أبوك", "جده": the word for a parent or grandparent with `whose` on the end. Further up there is no short word. */
const elder = (person, steps, whose) => {
  const word = person.gender === 'male' ? ['أبو', 'جد'][steps - 1] : ['أم', 'جدت'][steps - 1];
  return word ? word + whose : '';
};
const mercy = (person) => (person.status === 'deceased' && !person.hidden ? `الله يرحم${person.gender === 'male' ? 'ه' : 'ها'}` : '');
const notes = (...parts) => parts.filter(Boolean).join(' · ');

/** Two lines coming down from the person both share. */
function SharedLine({ path, family, onOpen, roles, aboutMe }) {
  const top = path.up.at(-1);
  const mine = path.up.slice(0, -1).reverse();
  const theirs = path.down.slice(1);
  const theirWhose = path.down.at(-1).gender === 'male' ? 'ه' : 'ها';

  const shared = () => {
    const up = mine.length, down = theirs.length;
    const word = up === down ? elder(top, up, aboutMe ? 'كم' : 'هم') : aboutMe && elder(top, up, 'ك');
    return notes(word || family.nameOf(top).slice(top.first_name.length).trim(), mercy(top));
  };
  const column = (people, last, whose) => people.map((p, i) => {
    const end = i === people.length - 1;
    return (
      <div key={p.id}>
        {i > 0 && <Line />}
        <PersonCard person={p} onOpen={onOpen} strong={end} note={end ? last : notes(whose && elder(p, people.length - 1 - i, whose), mercy(p))} />
      </div>
    );
  });

  return (
    <div>
      <div className="mx-auto w-[60%]">
        <PersonCard
          person={top}
          onOpen={onOpen}
          strong={!mine.length || !theirs.length}
          note={!mine.length ? roles[0] : !theirs.length ? roles[1] : shared()}
        />
      </div>
      <Line className="h-4" />
      {mine.length && theirs.length ? (
        <div className="grid grid-cols-2">
          <div className="min-w-0 pe-2">
            <div aria-hidden="true" className="ms-[calc(50%-1px)] -me-2 h-4 border-s-2 border-t-2 border-door" />
            {column(mine, roles[0], aboutMe && 'ك')}
          </div>
          <div className="min-w-0 ps-2">
            <div aria-hidden="true" className="-ms-2 me-[calc(50%-1px)] h-4 border-e-2 border-t-2 border-door" />
            {column(theirs, roles[1], theirWhose)}
          </div>
        </div>
      ) : (
        <div className="mx-auto w-[60%]">{mine.length > 0 ? column(mine, roles[0]) : column(theirs, roles[1])}</div>
      )}
    </div>
  );
}

/** Through marriage: one step under another, each named from your side. */
function Steps({ steps, family, onOpen, roles }) {
  const [me] = steps;
  return (
    <div className="mx-auto w-[60%]">
      {steps.map((p, i) => (
        <div key={p.id}>
          {i > 0 && <Line />}
          <PersonCard
            person={p}
            onOpen={onOpen}
            strong={i === 0 || i === steps.length - 1}
            note={i === 0 ? roles[0] : i === steps.length - 1 ? roles[1] : roles[2] && findKinship(family, me, p)?.phrase}
          />
        </div>
      ))}
    </div>
  );
}

const size = (answer) => (answer.length <= 10 ? 'text-[3.5rem]' : answer.length <= 20 ? 'text-[2.5rem]' : 'text-[2rem]');

/** "How are we related?", with the answer big and ready to send. `kin` is how `b` is related to `a`. */
export default function KinshipView({ family, tree, a, b, kin, me, onChange, onOpen }) {
  const aboutMe = !!me && a?.id === me.id;

  if (kin) {
    const answer = aboutMe ? kin.phrase : kin.about;
    const roles = [aboutMe ? 'أنت' : '', aboutMe ? kin.phrase : '', aboutMe];
    const message = `${family.nameOf(b)} ${kin.about}\n\n${tree.name}: ${treeLink(tree.slug)}`;
    return (
      <>
        <section aria-live="polite" className="bg-door text-center text-white">
          <div className="mx-auto max-w-2xl px-5 pt-4 pb-5">
            <p className="text-[1.0625rem] text-peach">{b.hidden ? b.first_name : family.shortName(b)}</p>
            <h1 className={`font-title leading-relaxed font-bold text-glow ${size(answer)}`}>{answer}</h1>
            {kin.detail && aboutMe && <p>{kin.detail}</p>}
          </div>
          <div className="studs-big" />
        </section>
        <div className={`${PAGE} pt-5`}>
          {kin.path
            ? <SharedLine path={kin.path} family={family} onOpen={onOpen} roles={roles} aboutMe={aboutMe} />
            : <Steps steps={kin.steps} family={family} onOpen={onOpen} roles={roles} />}
          <div className="mt-7 flex flex-col gap-2.5">
            <Button as="a" href={whatsAppUrl(message)} target="_blank" rel="noopener noreferrer">أرسل النتيجة بالواتساب</Button>
            <Button look="outline" onClick={() => onChange(a, null)}>اختر شخص ثاني</Button>
            <Button look="plain" onClick={() => onChange(null, b)}>غيّر الشخص الأول</Button>
          </div>
        </div>
      </>
    );
  }

  const same = a && b && a.id === b.id;
  return (
    <div className={`${PAGE} pt-4`}>
      <div className="mb-3"><PageTitle>شلون تقربون لبعض؟</PageTitle></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Chosen family={family} person={a} isMe={aboutMe} label="الشخص الأول" onPick={(p) => onChange(p, b)} onClear={() => onChange(null, b)} />
        <Chosen family={family} person={b} isMe={!!me && b?.id === me.id} label="الشخص الثاني" onPick={(p) => onChange(a, p)} onClear={() => onChange(a, null)} />
      </div>
      {same && <p className="mt-6 text-center text-lg">هذا نفس الشخص. اختر شخص ثاني.</p>}
      {a && b && !same && (
        <p className="mt-6 rounded-2xl border border-hair bg-white p-5 text-center">ما لقينا قرابة بينهم من المسجّل بالشجرة. يمكن ناقص أب أو أم أو زواج.</p>
      )}
    </div>
  );
}
