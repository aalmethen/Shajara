import { useState } from 'react';
import { treesAPI, errorText } from '../../api/client';
import { familyLink, groupCode, treeLink, whatsAppUrl } from '../../lib/share';
import Button from '../ui/Button';
import { Notice } from '../ui/Field';
import { PAGE, PageTitle, Section } from './parts';

const OUTSIDERS = [
  ['المتوفون', 'الاسم وسنة الميلاد والوفاة', true],
  ['الرجال الأحياء', 'الاسم بس، بدون تاريخ', true],
  ['النساء الأحياء', 'تظهر «بنت أحمد» بدون اسم', false],
  ['الصغار، ١٨ سنة وأقل', 'لا اسم ولا تاريخ', false],
  ['اللي ما نعرف عمره وما له زوجة ولا عيال', 'لا اسم ولا تاريخ', false],
  ['قصة العائلة', 'تبقى للعائلة', false],
];

function CopyButton({ text, look = 'plain', className, children }) {
  const [state, setState] = useState('');
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setState('done'); setTimeout(() => setState(''), 2000); } catch { setState('refused'); }
  };
  return (
    <>
      <Button look={look} className={className} onClick={copy}>{state === 'done' ? 'انتسخ' : children}</Button>
      {state === 'refused' && <p role="status" className="my-2 text-sm">ما قدرنا ننسخه. انسخه بيدك: <span dir="ltr" className="inline-block rounded-lg bg-peach px-2 break-all select-all">{text}</span></p>}
    </>
  );
}

const SendButton = ({ tree, url, ...props }) => (
  <Button as="a" href={whatsAppUrl(`*${tree.name}*\n${url}\nافتح الرابط واختر اسمك.`)} target="_blank" rel="noopener noreferrer" {...props} />
);

const ShownLink = ({ link, className = '' }) => <p dir="ltr" className={`truncate text-sm text-muted ${className}`}>{link.replace(/^https?:\/\//, '')}</p>;

/** What a relative sends on: the plain link, which still asks for the family's code. */
function Relative({ tree, link }) {
  return (
    <>
      <p className="mt-1 mb-3.5">
        {tree.visibility === 'family' ? 'أرسل الرابط لأهلك بالواتساب. اللي يفتحه يكتب رمز العائلة مرة وحدة.' : 'أرسل الرابط بالواتساب. يفتح لأي شخص، وبعض الأسماء تظل مخفية.'}
      </p>
      <div className="overflow-hidden rounded-2xl border border-hair bg-white">
        <img src="/link-picture.png" width="1200" height="630" alt="الصورة اللي تطلع مع الرابط" className="block h-auto w-full" />
        <div className="px-4 py-2.5">
          <b className="block">{tree.name}</b>
          <ShownLink link={link} className="text-right" />
        </div>
      </div>
      <div className="mt-3.5 flex flex-col gap-2.5">
        <SendButton tree={tree} url={link}>أرسل الرابط بالواتساب</SendButton>
        <CopyButton look="outline" text={link}>انسخ الرابط</CopyButton>
      </div>
      {tree.visibility === 'family' && <p className="mt-3.5 text-center text-sm text-muted">رابط العائلة اللي يفتح بدون رمز عند مسؤول الشجرة.</p>}
    </>
  );
}

/** Who can open the link, what outsiders would see, and sending it. */
export default function ShareView({ tree, role, onChanged, onPreview, ...given }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // Right after a change these come from the answer itself, so a failed refresh can't leave the old ones here.
  const [changed, setChanged] = useState(null);
  const { familyCode, familyKey } = changed || given;
  const [confirmCode, setConfirmCode] = useState(false);
  const link = treeLink(tree.slug);
  const closed = tree.visibility === 'family';

  const run = async (work) => {
    setBusy(true);
    setError('');
    try { await work(); await onChanged(); } catch (err) { setError(errorText(err)); } finally { setBusy(false); }
  };

  const title = <PageTitle>مشاركة الشجرة</PageTitle>;
  if (role !== 'admin') return <div className={`${PAGE} pt-4`}>{title}<Relative tree={tree} link={link} /></div>;

  const family = familyKey && familyLink(tree.slug, familyKey, tree.name);
  return (
    <div className={`${PAGE} pt-3`}>
      {title}
      <div className="mt-1 empty:hidden"><Notice>{error}</Notice></div>

      {family && (
        <section className="mt-1.5 rounded-2xl border-2 border-door bg-white px-4 pt-2.5 pb-1">
          <h2 className="text-[1.0625rem] font-bold">رابط العائلة</h2>
          <p className="mb-2.5 text-sm">يفتح الشجرة كاملة بضغطة وحدة. <b>أي شخص يوصله يشوف كل الأسماء</b>، حتى لو حوّله له أحد، فأرسله للعائلة بس.</p>
          <SendButton tree={tree} url={family} className="w-full">أرسل رابط العائلة بالواتساب</SendButton>
          <CopyButton text={family} className="w-full">انسخ الرابط</CopyButton>
        </section>
      )}

      <section className="mt-2.5 rounded-2xl border border-hair bg-white px-4 py-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-bold">رمز العائلة</h2>
            <p dir="ltr" className="text-2xl font-bold tracking-wider text-door">{groupCode(familyCode)}</p>
          </div>
          <CopyButton text={familyCode} className="-me-3">انسخ</CopyButton>
        </div>
        <p className="text-sm text-muted">للي يبي يكتبه بيده بدل الرابط.</p>
        {confirmCode ? (
          <div className="mt-3 border-t border-hair pt-3 pb-1">
            <p>الرابط والرمز القديمين يوقفون على طول، وكل العائلة ما عدا المسؤولين تحتاج الرابط الجديد. نغيّرهم؟</p>
            <div className="mt-2 flex gap-2">
              <Button disabled={busy} onClick={() => run(async () => { setChanged(await treesAPI.newCode(tree.id)); setConfirmCode(false); })}>غيّرهم</Button>
              <Button look="plain" onClick={() => setConfirmCode(false)}>خلهم</Button>
            </div>
          </div>
        ) : (
          <Button look="plain" onClick={() => setConfirmCode(true)} className="-ms-4 text-start">وصل الرابط أو الرمز لأحد من برة؟ غيّرهم</Button>
        )}
      </section>

      <Section title="منو يقدر يفتح الشجرة؟">
        <div role="radiogroup" aria-label="منو يقدر يفتح الشجرة؟" className="space-y-2">
          {[
            ['family', 'العائلة فقط', 'برابط العائلة أو برمزها، بدون حساب.'],
            ['link', 'أي شخص', 'الرابط العام يفتح للكل، ويشوفون المسموح تحت بس.'],
          ].map(([value, name, text]) => {
            const on = tree.visibility === value;
            return (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={on}
                disabled={busy}
                onClick={() => !on && run(() => treesAPI.update(tree.id, { visibility: value }))}
                className={`flex w-full items-start gap-3 rounded-btn px-3.5 py-2 text-start ${on ? 'border-2 border-door bg-peach' : 'border-[1.5px] border-edge bg-white'}`}
              >
                <span aria-hidden="true" className={`mt-1 size-5 shrink-0 rounded-full bg-white ${on ? 'border-[6px] border-door' : 'border-2 border-edge'}`} />
                <span><b className="block">{name}</b><span className="block text-sm text-muted">{text}</span></span>
              </button>
            );
          })}
        </div>
      </Section>

      <Section title="شنو يشوف اللي من برة العائلة؟">
        {closed && <p className="mb-2">الحين ما يشوف شي. لو فتحت الشجرة للكل، يشوف هذا:</p>}
        <ul className="rounded-2xl border border-hair bg-white px-4">
          {OUTSIDERS.map(([who, what, shown]) => (
            <li key={who} className="flex items-center justify-between gap-3 border-b border-hair py-3 last:border-0">
              <span><b className="block">{who}</b><span className="text-sm text-muted">{what}</span></span>
              <span className={`shrink-0 rounded-full px-3 py-0.5 text-sm font-bold ${shown ? 'bg-leaf text-white' : 'bg-hair text-ink'}`}>{shown ? 'ظاهر' : 'مخفي'}</span>
            </li>
          ))}
        </ul>
        <Button look="outline" onClick={onPreview} className="mt-3 w-full">شوفها مثل ما يشوفها الضيف</Button>
      </Section>

      {!closed && (
        <Section title="الرابط العام">
          <div className="rounded-2xl border border-hair bg-white px-4 pt-3 pb-1">
            <p>للي من برة العائلة. ما يشوفون إلا المسموح فوق.</p>
            <ShownLink link={link} className="my-2 text-right" />
            <SendButton tree={tree} url={link} look="outline" className="w-full">أرسل الرابط العام بالواتساب</SendButton>
            <CopyButton text={link} className="w-full">انسخ الرابط العام</CopyButton>
          </div>
        </Section>
      )}
    </div>
  );
}
