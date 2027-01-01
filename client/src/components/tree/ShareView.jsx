import { useState } from 'react';
import { treesAPI, errorText } from '../../api/client';
import { groupCode, treeLink, whatsAppUrl } from '../../lib/share';
import Button from '../ui/Button';
import { Notice } from '../ui/Field';
import { BottomBar, Section } from './parts';

const OUTSIDERS = [
  ['المتوفون', 'الاسم وسنة الميلاد والوفاة', true],
  ['الرجال الأحياء', 'الاسم بس، بدون تاريخ', true],
  ['النساء الأحياء', 'تظهر «بنت أحمد» بدون اسم', false],
  ['الصغار، ١٨ سنة وأقل', 'لا اسم ولا تاريخ', false],
  ['اللي ما نعرف عمره وما له زوجة ولا عيال', 'لا اسم ولا تاريخ', false],
];

function CopyButton({ text, children }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 2000); } catch { setDone(false); }
  };
  return <Button look="plain" onClick={copy}>{done ? 'انتسخ' : children}</Button>;
}

/** Who can open the link, what outsiders would see, and sending it. */
export default function ShareView({ tree, role, familyCode, onChanged, onPreview }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmCode, setConfirmCode] = useState(false);
  const isAdmin = role === 'admin';
  const link = treeLink(tree.slug);
  const closed = tree.visibility === 'family';

  const run = async (work) => {
    setBusy(true);
    setError('');
    try { await work(); await onChanged(); } catch (err) { setError(errorText(err)); } finally { setBusy(false); }
  };

  const message = [
    `${tree.name} 🌳`,
    link,
    ...(isAdmin && closed ? [`رمز العائلة: ${groupCode(familyCode)}`, 'افتح الرابط، اكتب الرمز مرة واحدة، واختر اسمك.'] : ['افتح الرابط واختر اسمك.']),
  ].join('\n');

  return (
    <>
      <div className="mx-auto max-w-2xl px-4 pt-5 pb-32">
        <h1 className="text-2xl font-bold">مشاركة الشجرة</h1>
        <div className="mt-3"><Notice>{error}</Notice></div>

        {isAdmin && (
          <Section title="منو يقدر يفتح الرابط؟">
            <div role="radiogroup" aria-label="منو يقدر يفتح الرابط؟" className="space-y-2">
              {[
                ['family', 'العائلة فقط', 'يفتح الرابط ويكتب رمز العائلة مرة واحدة، بدون حساب.'],
                ['link', 'أي شخص عنده الرابط', 'اللي ما عنده الرمز يشوف المسموح تحت بس.'],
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

        {isAdmin && (
          <Section title="رمز العائلة">
            <div className="rounded-2xl border border-line bg-white p-4">
              <div className="flex items-center justify-between gap-3">
                <span dir="ltr" className="text-2xl font-bold tracking-widest">{groupCode(familyCode)}</span>
                <CopyButton text={familyCode}>انسخ</CopyButton>
              </div>
              {confirmCode ? (
                <div className="mt-3 border-t border-line pt-3">
                  <p>كل العائلة، ما عدا المسؤولين، لازم يكتبون الرمز الجديد. نغيّره؟</p>
                  <div className="mt-2 flex gap-2">
                    <Button disabled={busy} onClick={() => run(async () => { await treesAPI.newCode(tree.id); setConfirmCode(false); })}>غيّر الرمز</Button>
                    <Button look="plain" onClick={() => setConfirmCode(false)}>خله</Button>
                  </div>
                </div>
              ) : (
                <Button look="plain" onClick={() => setConfirmCode(true)} className="-ms-4">وصل الرمز لأحد من برة؟ غيّره</Button>
              )}
            </div>
          </Section>
        )}

        {!isAdmin && closed && <p className="mt-4">اللي ترسل له الرابط يحتاج رمز العائلة بعد. اطلبه من مسؤول الشجرة.</p>}

        {isAdmin && (
          <Section title="شنو يشوف اللي من برة العائلة؟">
            {closed && <p className="mb-2">الحين ما يشوف شي. لو فتحت الرابط للكل، يشوف هذا:</p>}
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

        <Section title="الرابط">
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-line bg-white p-2 ps-4">
            <span dir="ltr" className="min-w-0 truncate text-sm">{link}</span>
            <CopyButton text={link}>انسخ</CopyButton>
          </div>
        </Section>
      </div>

      <BottomBar>
        <Button as="a" href={whatsAppUrl(message)} target="_blank" rel="noopener noreferrer">
          {isAdmin && closed ? 'أرسل الرابط والرمز بالواتساب' : 'أرسل الرابط بالواتساب'}
        </Button>
      </BottomBar>
    </>
  );
}
