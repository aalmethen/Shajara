import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { inviteAPI, errorText } from '../api/client';
import { useAuth } from '../contexts/AuthContext';
import { inviteIn } from '../lib/share';
import { loginOf } from '../lib/words';
import Button from '../components/ui/Button';
import { Hero } from '../components/ui/Door';
import Field, { LoginField, Notice } from '../components/ui/Field';
import { Loading } from '../components/ui/Status';

const QUIET = 'inline-block p-2 font-bold text-door underline';

/** Someone invited to edit a tree, or to run it, arrives here, and leaves with their own login, inside that tree. */
export default function Invite() {
  const { hash } = useLocation();
  const token = inviteIn(hash);
  return <OneInvite key={token} token={token} />;
}

function OneInvite({ token }) {
  const { user, loading, login, logout, registerInvited } = useAuth();
  const navigate = useNavigate();
  const [invite, setInvite] = useState(token ? { state: 'loading' } : { state: 'over', message: 'رابط الدعوة ناقص. انسخه كامل من الرسالة.' });
  const [hasAccount, setHasAccount] = useState(false);
  const [values, setValues] = useState({ name: '', login: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (field) => (e) => setValues((v) => ({ ...v, [field]: e.target.value }));

  const enter = useCallback(
    (slug, invitedTo) => navigate(`/tree/${encodeURIComponent(slug)}`, { replace: true, state: invitedTo ? { invitedTo } : null }),
    [navigate],
  );

  const who = user?.id;
  const look = useCallback(() => inviteAPI.look(token).then(
    (res) => {
      if (res.state === 'member' && res.role === 'editor') enter(res.slug);
      else setInvite(res);
    },
    (err) => setInvite({ state: err.response?.status === 410 ? 'over' : 'error', message: errorText(err) }),
  ), [token, enter]);
  // Looks again when someone signs in or out here, but not in the middle of accepting.
  useEffect(() => { if (token && !loading && !busy) look(); }, [loading, who]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = (work) => async (e) => {
    e?.preventDefault();
    setBusy(true);
    setError('');
    try {
      enter(await work(), invite.role || 'editor');
    } catch (err) {
      const answer = err.response;
      if (answer?.data?.hasAccount) {
        setHasAccount(true);
        setValues((v) => ({ ...v, password: '' }));
        setError('هذا البريد له حساب من قبل. اكتب كلمة مروره عشان تدخل فيه.');
      } else if (answer?.status === 410) {
        // Perhaps used a moment ago by this very person, and the answer got lost on the way. Looking again tells.
        await look();
      } else {
        if (answer?.status === 401 && user) logout(); // the login on this phone has ended
        setError(errorText(err));
      }
      setBusy(false);
    }
  };
  const join = run(async () => (await inviteAPI.join(token)).slug);
  const signIn = run(async () => {
    await login({ login: values.login, password: values.password });
    return (await inviteAPI.join(token)).slug;
  });
  const register = run(() => registerInvited({ token, ...values }));

  if (loading || invite.state === 'loading') return <Loading text="نفتح لك الدعوة" onRetry={look} />;

  if (invite.state !== 'open') {
    const isAdmin = invite.state === 'member';
    return (
      <>
        <Hero title={invite.tree || 'شجرة العائلة'} />
        <main className="mx-auto flex max-w-md flex-col items-center gap-4 px-5 pt-8 text-center">
          <p className="text-lg">{isAdmin ? `أنت مسؤول هذي الشجرة. ${!invite.open ? 'هذي الدعوة ما عادت تشتغل.' : invite.main ? 'الدعوة ما انستخدمت، فأرسلها لصاحبها.' : ''}` : invite.message}</p>
          {isAdmin && <Button className="w-full" onClick={() => enter(invite.slug)}>افتح الشجرة</Button>}
          {invite.state === 'used' && (user
            ? <p className="text-muted">إذا أنت اللي قبلتها، ادخل بالحساب اللي سوّيته وقتها. <button type="button" onClick={logout} className={QUIET}>خروج من <span dir="ltr">{loginOf(user)}</span></button></p>
            : <><p className="text-muted">أنت اللي قبلتها؟ ادخل بحسابك.</p><Button as={Link} to={`/login?next=${encodeURIComponent(`/tree/${invite.slug}`)}`} className="w-full">دخول</Button></>)}
          {invite.state === 'error' && <Button onClick={() => { setInvite({ state: 'loading' }); look(); }}>جرّب مرة ثانية</Button>}
          <Link to="/" className={QUIET}>الصفحة الرئيسية</Link>
        </main>
      </>
    );
  }

  const runs = invite.role === 'admin';
  return (
    <>
      <Hero title={invite.tree} text={runs ? `${invite.from} يدعوك تصير مسؤول عن الشجرة` : `${invite.from} يدعوك تعدّل الشجرة`} />
      <main className="mx-auto max-w-md px-4 py-5">
        <p className="mb-4">{runs ? 'تقدر تعدّل كل شي بهالشجرة، وتقرر منو يفتحها ومنو يعدّلها.' : 'تقدر تضيف أشخاص وتعدّل بياناتهم، بهالشجرة بس.'} الدعوة تشتغل مرة وحدة.</p>
        {user ? (
          <div className="space-y-4 rounded-2xl border border-hair bg-white p-5">
            <Notice>{error}</Notice>
            <p>حسابك: <b>{user.name}</b><span dir="ltr" className="block text-right text-sm break-all text-muted">{loginOf(user)}</span></p>
            <Button disabled={busy} onClick={join} className="w-full">{busy ? 'لحظة…' : 'اقبل الدعوة'}</Button>
            <Button look="plain" disabled={busy} onClick={logout} className="w-full">هذا مو حسابي</Button>
          </div>
        ) : (
          <>
            <form key={hasAccount ? 'in' : 'up'} onSubmit={hasAccount ? signIn : register} className="space-y-4 rounded-2xl border border-hair bg-white p-5">
              <Notice>{error}</Notice>
              {!hasAccount && <Field label="اسمك" value={values.name} onChange={set('name')} autoComplete="name" maxLength={60} required />}
              <LoginField
                label={hasAccount ? 'اسم المستخدم أو البريد' : 'اختر اسم مستخدم'}
                hint={hasAccount ? undefined : 'بالإنجليزي وبدون مسافات. تدخل فيه كل مرة. وتقدر تكتب بريدك بداله.'}
                placeholder={hasAccount ? undefined : 'salem.k'}
                value={values.login}
                onChange={set('login')}
              />
              <Field
                label={hasAccount ? 'كلمة المرور' : 'اختر كلمة مرور'}
                hint={hasAccount ? undefined : '٨ أحرف أو أكثر. احفظها زين، لأن ما فيه طريقة ترجّعها لو نسيتها.'}
                type="password"
                value={values.password}
                onChange={set('password')}
                autoComplete={hasAccount ? 'current-password' : 'new-password'}
                minLength={hasAccount ? undefined : 8}
                autoFocus={hasAccount}
                dir="ltr"
                required
              />
              <Button type="submit" disabled={busy} className="w-full">{busy ? 'لحظة…' : hasAccount ? 'ادخل واقبل الدعوة' : 'سوّ الحساب وافتح الشجرة'}</Button>
            </form>
            <p className="mt-4 text-center">
              <button type="button" onClick={() => { setHasAccount(!hasAccount); setError(''); }} className={QUIET}>{hasAccount ? 'ما عندي حساب' : 'عندي حساب من قبل'}</button>
            </p>
          </>
        )}
      </main>
    </>
  );
}
