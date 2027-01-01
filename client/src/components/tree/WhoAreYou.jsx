import PersonSearch from './PersonSearch';
import Button from '../ui/Button';

/** Asked once, so the tree opens on you and can say how everyone is related to you. */
export default function WhoAreYou({ family, onPick, onSkip }) {
  return (
    <section className="rounded-2xl border-2 border-gold-line bg-white p-5">
      <h2 className="text-xl font-bold">منو أنت؟</h2>
      <p className="mt-1 mb-4 text-muted">اختر اسمك، ونقول لك شلون يقرب لك أي شخص بالشجرة.</p>
      <PersonSearch family={family} onPick={onPick} label="اسمك" placeholder="مثال: يوسف بن أحمد" />
      <Button look="plain" onClick={onSkip} className="mt-3 w-full">أتصفح بس</Button>
    </section>
  );
}
