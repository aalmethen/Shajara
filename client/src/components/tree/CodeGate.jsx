import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { treesAPI, errorText } from '../../api/client';
import Button from '../ui/Button';
import { Hero } from '../ui/Door';
import Field, { Notice } from '../ui/Field';

/** The first thing a relative sees: type the family's code, once. */
export default function CodeGate({ slug, name, text, oldLink, onOpen }) {
  const { pathname } = useLocation();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await treesAPI.enter(slug, { code });
      await onOpen();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
    <Hero title={name} text={text || 'الشجرة للعائلة بس'} />
    <main className="mx-auto max-w-md px-4 py-5">
      <form onSubmit={submit} className="space-y-4 rounded-2xl border border-hair bg-white p-5">
        <Notice>{error || (oldLink && 'هذا الرابط قديم لأن رمز العائلة تغيّر. اطلب الرابط الجديد من مسؤول الشجرة، أو اكتب الرمز الجديد.')}</Notice>
        <Field
          label="رمز العائلة"
          hint="٨ أرقام، تلقاها عند مسؤول الشجرة. تكتبها مرة وحدة بس."
          value={code}
          onChange={(e) => setCode(e.target.value)}
          inputMode="numeric"
          autoComplete="off"
          dir="ltr"
          code
          required
        />
        <Button type="submit" disabled={busy || !code.trim()} className="w-full">{busy ? 'لحظة…' : 'افتح الشجرة'}</Button>
      </form>
      <p className="mt-6 text-center">
        <Link to={`/login?next=${encodeURIComponent(pathname)}`} className="inline-block p-2 font-bold text-door underline">أنا مسؤول الشجرة</Link>
      </p>
    </main>
    </>
  );
}
