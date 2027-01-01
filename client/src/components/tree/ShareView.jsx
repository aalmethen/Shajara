import { useState } from 'react';
import { treesAPI, errorText } from '../../api/client';
import { familyLink, groupCode, treeLink, whatsAppUrl } from '../../lib/share';
import Button from '../ui/Button';
import { Notice } from '../ui/Field';
import { BottomBar, Section } from './parts';

const OUTSIDERS = [
  ['المتوفون', 'الاسم وسنة الميلاد والوفاة', true],
  ['الرجال الأحياء', 'الاسم بس، بدون تاريخ', true],
  ['النساء الأحياء', 'تظهر «بنت أحمد» بدون اسم', false],
  ['الصغار، ١٨ سنة وأقل', 'لا اسم ولا تاريخ', false],
  ['اللي ما نعرف عمره وما له زوجة ولا عيال', 'لا اسم ولا تاريخ', false],
  ['قصة العائلة', 'تبقى للعائلة', false],
];

function CopyButton({ text, children }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 2000); } catch { setDone(false); }
  };
  return <Button look="plain" onClick={copy}>{done ? 'انتسخ' : children}</Button>;
}

const LinkRow = ({ link }) => (
  <div className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-line ps-3">
    <span dir="ltr" className="min-w-0 truncate text-sm">{link}</span>
    <CopyButton text={link}>انسخ</CopyButton>
  </div>
);

/** Who can open the link, what outsiders would see, and sending it. */
export default function ShareView({ tree, role, onChanged, onPreview, ...given }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // Right after a change these come from the answer itself, so a failed refresh can't leave the old ones here.
  const [changed, setChanged] = useState(null);
  const { familyCode, familyKey } = changed || given;
  const [confirmCode, setConfirmCode] = useState(false);
  const isAdmin = role === 'admin';
  const link = treeLink(tree.slug);
  const closed = tree.visibility === 'family';

  const run = async (work) => {
    setBusy(true);
    setError('');
    try { await work(); await onChanged(); } catch (err) { setError(errorText(err)); } finally { setBusy(false); }
  };

  const family = isAdmin && familyKey && familyLink(tree.slug, familyKey);
  const send = (url) => whatsAppUrl(`${tree.name} 🌳\n${url}\nافتح الرابط واختر اسمك.`);

  return (
    <>
      <div className="mx-auto max-w-2xl px-4 pt-5 pb-32">
        <h1 className="text-2xl font-bold">مشاركة الشجرة</h1>
        <div className="mt-3"><Notice>{error}</Notice></div>

        {isAdmin && (
          <Section title="منو يقدر يفتح الشجرة؟">
            <div role="radiogroup" aria-label="منو يقدر يفتح الشجرة؟" className="space-y-2">
              {[
                ['family', 'العائلة فقط', 'برابط العائلة أو برمزها، بدون حساب.'],
                ['link', 'أي شخص', 'الرابط العام يفتح للكل، ويشوفون المسموح تحت بس.'],
              ].map(([value, title, text]) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={tree.visibility === value}
                  disabled={busy}
                  onClick={() => tree.visibility !== value && run(() => treesAPI.update(tree.id, { visibility: value }))}
                  className={`flex w-full items-start gap-3 rounded-2xl bg-white p-4 text-start ${tree.visibility === value ? 'border-2 border-gold-line' : 'border border-line'}`}
                >
                  <span aria-hidden="true" className={`mt-1.5 size-4 shrink-0 rounded-full border-2 ${tree.visibility === value ? 'border-gold bg-gold shadow-[inset_0_0_0_2px_white]' : 'border-muted'}`} />
                  <span><b className="block">{title}</b><span className="text-sm text-muted">{text}</span></span>
                </button>
              ))}
            </div>
          </Section>
        )}

        {family && (
          <Section title="رابط العائلة">
            <div className="rounded-2xl border border-line bg-white p-4">
              <p>يفتح الشجرة كاملة بضغطة وحدة، بدون رمز ولا حساب.</p>
              <p className="mt-2 rounded-xl bg-sand px-3 py-2"><b>انتبه:</b> أي شخص يوصله هذا الرابط يشوف كل الأسماء، حتى لو حوّله له أحد. أرسله للعائلة بس.</p>
              <LinkRow link={family} />
            </div>
          </Section>
        )}

        {isAdmin && (
          <Section title="رمز العائلة">
            <div className="rounded-2xl border border-line bg-white p-4">
              <p className="text-sm text-muted">للي يبي يكتبه بيده بدل الرابط.</p>
              <div className="flex items-center justify-between gap-3">
                <span dir="ltr" className="text-2xl font-bold tracking-widest">{groupCode(familyCode)}</span>
                <CopyButton text={familyCode}>انسخ</CopyButton>
              </div>
              {confirmCode ? (
                <div className="mt-3 border-t border-line pt-3">
                  <p>الرابط والرمز القديمين يوقفون على طول، وكل العائلة ما عدا المسؤولين تحتاج الرابط الجديد. نغيّرهم؟</p>
                  <div className="mt-2 flex gap-2">
                    <Button disabled={busy} onClick={() => run(async () => { setChanged(await treesAPI.newCode(tree.id)); setConfirmCode(false); })}>غيّرهم</Button>
                    <Button look="plain" onClick={() => setConfirmCode(false)}>خلهم</Button>
                  </div>
                </div>
              ) : (
                <Button look="plain" onClick={() => setConfirmCode(true)} className="-ms-4">وصل الرابط أو الرمز لأحد من برة؟ غيّرهم</Button>
              )}
            </div>
          </Section>
        )}

        {!isAdmin && closed && <p className="mt-4">اللي ترسل له هذا الرابط يحتاج رمز العائلة. رابط العائلة اللي يفتح بضغطة عند مسؤول الشجرة.</p>}

        {isAdmin && (
          <Section title="شنو يشوف اللي من برة العائلة؟">
            {closed && <p className="mb-2">الحين ما يشوف شي. لو فتحت الشجرة للكل، يشوف هذا:</p>}
            <ul className="rounded-2xl border border-line bg-white px-4">
              {OUTSIDERS.map(([who, what, shown]) => (
                <li key={who} className="flex items-center justify-between gap-3 border-b border-line py-3 last:border-0">
                  <span><b className="block">{who}</b><span className="text-sm text-muted">{what}</span></span>
                  <span className={`shrink-0 rounded-full px-3 py-0.5 text-sm font-bold ${shown ? 'bg-leaf text-white' : 'bg-line text-ink'}`}>{shown ? 'ظاهر' : 'مخفي'}</span>
                </li>
              ))}
            </ul>
            <Button look="outline" onClick={onPreview} className="mt-3 w-full">شوفها مثل ما يشوفها الضيف</Button>
          </Section>
        )}

        {(!isAdmin || !closed) && (
          <Section title={isAdmin ? 'الرابط العام' : 'الرابط'}>
            <div className="rounded-2xl border border-line bg-white p-4">
              {isAdmin && <p>للي من برة العائلة. ما يشوفون إلا المسموح فوق.</p>}
              <LinkRow link={link} />
              {isAdmin && <Button as="a" look="plain" className="-ms-4" href={send(link)} target="_blank" rel="noopener noreferrer">أرسل الرابط العام بالواتساب</Button>}
            </div>
          </Section>
        )}
      </div>

      <BottomBar>
        <Button as="a" href={send(family || link)} target="_blank" rel="noopener noreferrer">
          {family ? 'أرسل رابط العائلة بالواتساب' : 'أرسل الرابط بالواتساب'}
        </Button>
      </BottomBar>
    </>
  );
}
