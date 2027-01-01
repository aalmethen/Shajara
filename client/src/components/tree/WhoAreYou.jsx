import PersonSearch from './PersonSearch';
import Button from '../ui/Button';

/** Asked once, so the tree opens on you and can say how everyone is related to you. */
export default function WhoAreYou({ family, onPick, onSkip }) {
  return (
    <section className="rounded-2xl border-2 border-door bg-white px-4.5 pt-3.5 pb-1.5">
      <h2 className="text-[1.4375rem] font-bold">منو أنت؟</h2>
      <p className="mb-2.5 text-muted">اختر اسمك، ونقول لك شلون يقرب لك أي شخص.</p>
      <PersonSearch family={family} onPick={onPick} label="اسمك" hideLabel placeholder="اكتب اسمك، مثل: يوسف بن أحمد" />
      <Button look="plain" onClick={onSkip} className="w-full">أتصفح بس</Button>
    </section>
  );
}

/** The same place once you have answered. */
export const Welcome = ({ me, onMine, onForget }) => (
  <section className="rounded-2xl border-2 border-door bg-white px-4.5 py-3.5">
    <h2 className="text-[1.4375rem] font-bold">أهلاً {me.first_name}</h2>
    <div className="mt-2 flex flex-wrap gap-2">
      <Button onClick={onMine} className="flex-1">صفحتي</Button>
      <Button look="plain" onClick={onForget}>مو أنت؟ غيّر</Button>
    </div>
  </section>
);
