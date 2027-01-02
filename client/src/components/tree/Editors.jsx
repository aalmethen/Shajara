import { useCallback, useEffect, useState } from 'react';
import { membersAPI, errorText } from '../../api/client';
import { inviteLink, whatsAppUrl } from '../../lib/share';
import { loginOf, roleName } from '../../lib/words';
import Button from '../ui/Button';
import Field, { Choice, Notice } from '../ui/Field';
import Sheet from '../ui/Sheet';
import { CopyButton, Section } from './parts';

const timeOf = (date) => new Intl.DateTimeFormat('ar-KW-u-nu-arab-ca-gregory', { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' }).format(new Date(date));

/** What each kind of invite gives, said before it is made. */
const GIVES = {
  editor: {
    can: 'يضيف أشخاص وزواجات، ويعدّلهم ويحذفهم، بهالشجرة بس.',
    cannot: 'يغيّر الرابط أو الرمز، أو منو يفتح الشجرة، أو يدعو أحد.',
  },
  admin: {
    can: 'يضيف ويعدّل ويحذف أي شخص بهالشجرة، حتى من ملف، ويغيّر اسمها وقصتها. ويغيّر الرابط والرمز، ويفتحها لأي شخص أو يسكرها. ويدعو ناس تعدّل، ويشيل أي واحد يعدّل، وينزّل نسخة فيها كل الأسماء.',
    cannot: 'يشيلك أو يشيل مسؤول ثاني، أو يضيف مسؤول، أو يشوف شجراتك الثانية، أو يمسح الشجرة نفسها.',
  },
};

/** Makes one invite, then shows its link. The link is not kept anywhere, so this is the only time it shows. */
function InviteSheet({ tree, canInviteAdmin, onMade, onClose }) {
  const [label, setLabel] = useState('');
  const [role, setRole] = useState('editor');
  const [made, setMade] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const make = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      setMade(await membersAPI.invite(tree.id, { label, role }));
      onMade();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  if (made) {
    const link = inviteLink(made.token);
    const toRun = made.invite.role === 'admin';
    const message = `*${tree.name}*\n${toRun ? 'هذي دعوتك تصير مسؤول عن الشجرة' : 'هذي دعوتك لتعديل الشجرة'}:\n${link}\nتشتغل مرة وحدة، لين ${timeOf(made.invite.expires_at)}. لا تحوّلها لأحد.`;
    return (
      <Sheet key="made" title={`دعوة ${made.invite.label}`} onClose={onClose}>
        <div className="space-y-3">
          <p><b>أرسلها بالخاص، مو بقروب.</b> أول واحد يفتحها ويسوّي حسابه {toRun ? 'هو اللي يصير مسؤول.' : 'هو اللي يعدّل.'}</p>
          <Button as="a" href={whatsAppUrl(message)} target="_blank" rel="noopener noreferrer" className="w-full">أرسل الدعوة بالواتساب</Button>
          <CopyButton look="outline" text={link} className="w-full">انسخ رابط الدعوة</CopyButton>
          <p className="text-sm text-muted">الرابط يطلع لك هالمرة بس. لو ضاع، اسحب الدعوة وسوّ وحدة جديدة.</p>
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet key="new" title="دعوة جديدة" onClose={onClose}>
      <form onSubmit={make} className="space-y-4">
        <Notice>{error}</Notice>
        <Field label="لمنو الدعوة؟" hint="عشان تعرفها بالقائمة عندك. ما يشوفها غير المسؤولين." value={label} onChange={(e) => setLabel(e.target.value)} placeholder="أبو محمد" maxLength={60} autoComplete="off" autoFocus required />
        {canInviteAdmin && <Choice label="شنو يصير؟" value={role} onChange={setRole} options={[{ value: 'editor', label: 'يعدّل' }, { value: 'admin', label: 'مسؤول' }]} />}
        <ul className="list-disc space-y-1 ps-5">
          <li><b>يقدر:</b> {GIVES[role].can}</li>
          <li><b>ما يقدر:</b> {GIVES[role].cannot}</li>
        </ul>
        <Button type="submit" disabled={busy || !label.trim()} className="w-full">{busy ? 'لحظة…' : 'سوّ الدعوة'}</Button>
      </form>
    </Sheet>
  );
}

/** One line of the list, with a question before it goes. */
function Row({ name, tag, children, action, question, yes, onYes }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <li className="border-b border-hair py-2.5 last:border-0">
      <div className="flex items-center justify-between gap-3">
        <span className="min-w-0 flex-1">
          <b className="break-words">{name}</b>
          {tag && <span className="ms-2 inline-block rounded-full bg-peach px-3 text-sm font-bold text-door">{tag}</span>}
          <span className="block text-sm text-muted">{children}</span>
        </span>
        {action && <button type="button" aria-expanded={asking} onClick={() => setAsking(!asking)} aria-label={`${action} ${name}`} className="min-h-11 shrink-0 rounded-lg px-3 font-bold text-danger hover:bg-danger/10">{action}</button>}
      </div>
      {asking && (
        <div className="mt-2 border-t border-hair pt-2">
          <p>{question}</p>
          <div className="mt-2 flex gap-2">
            <Button look="danger" disabled={busy} onClick={async () => { setBusy(true); await onYes(); setBusy(false); setAsking(false); }}>{yes}</Button>
            <Button look="plain" onClick={() => setAsking(false)}>لا، خله</Button>
          </div>
        </div>
      )}
    </li>
  );
}

/** Who can edit the tree, for its admins: everyone with an account, and the invites still out. */
export default function Editors({ tree }) {
  const [list, setList] = useState(null);
  const [error, setError] = useState('');
  const [inviting, setInviting] = useState(false);

  const load = useCallback(
    () => membersAPI.list(tree.id).then((res) => {
      // A server from before owners answers in another shape, and would let any admin remove any other.
      if (!Array.isArray(res.invites) || res.canInviteAdmin === undefined) { setError('هذا القسم مو جاهز للحين. جرّب بعد شوي'); return; }
      setList(res);
      setError('');
    }, (err) => setError(errorText(err))),
    [tree.id],
  );
  useEffect(() => { load(); }, [load]);

  const run = async (work) => {
    try {
      await work();
      await load();
    } catch (err) {
      await load(); // what the list says may be why it was refused
      setError(errorText(err));
    }
  };

  return (
    <Section title="منو يقدر يعدّل الشجرة؟">
      <div className="mb-2 empty:hidden"><Notice>{error}</Notice></div>
      {!list && !error && <p role="status" className="text-muted">لحظة…</p>}
      {list && (
        <ul className="rounded-2xl border border-hair bg-white px-4">
          {list.members.map((m) => (
            <Row
              key={m.id}
              name={m.name}
              tag={m.you ? `${roleName(m.role, m.main)} · أنت` : roleName(m.role, m.main)}
              action={m.removable ? 'شيل' : null}
              question={`نوقف دخول ${m.name}؟ يوقف على طول، والتعديلات اللي صارت تبقى. ${m.role === 'admin' ? 'المسؤول يعرف رمز العائلة، فغيّره بعدها إذا ما تبيه يشوف الشجرة. واللي دعاهم يبقون، شيلهم بعد إذا تبي.' : 'واللي عنده رابط العائلة يقدر يشوف الشجرة بعد.'}${list.invites.length ? ' وانتبه: عندك دعوة ما انقبلت، اسحبها إذا رابطها عنده.' : ''}`}
              yes="وقّف الدخول"
              onYes={() => run(() => membersAPI.remove(tree.id, m.id))}
            >
              {loginOf(m) && <span dir="ltr" className="inline-block max-w-full break-all">{loginOf(m)}</span>}
              {m.invited_as && <span className="block">دخل بدعوة «{m.invited_as}»</span>}
            </Row>
          ))}
          {list.invites.map((i) => (
            <Row
              key={i.id}
              name={i.label}
              tag={i.role === 'admin' ? 'دعوة مسؤول ما انقبلت' : 'دعوة ما انقبلت'}
              action={i.removable ? 'اسحب' : null}
              question="نسحب الدعوة؟ الرابط اللي أرسلته يوقف على طول."
              yes="اسحبها"
              onYes={() => run(() => membersAPI.withdraw(tree.id, i.id))}
            >
              تشتغل لين {timeOf(i.expires_at)}
            </Row>
          ))}
        </ul>
      )}
      {list && <p className="mt-2 text-sm text-muted">الاسم مثل ما كتبه صاحب الحساب.</p>}
      {list && <Button look="outline" onClick={() => setInviting(true)} className="mt-3 w-full">+ ادعُ أحد</Button>}
      {inviting && <InviteSheet tree={tree} canInviteAdmin={list.canInviteAdmin} onMade={load} onClose={() => setInviting(false)} />}
    </Section>
  );
}
