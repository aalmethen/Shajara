import { useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { errorText } from '../api/client';
import { useAuth } from '../contexts/AuthContext';
import Button from '../components/ui/Button';
import Field, { LoginField, Notice } from '../components/ui/Field';
import Page from '../components/ui/Page';

/** Login, and with `signUp` the form for someone starting a family's tree. */
export default function Login({ signUp = false }) {
  const { user, login, register } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [values, setValues] = useState({ name: '', email: '', password: '', signup_code: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (field) => (e) => setValues((v) => ({ ...v, [field]: e.target.value }));

  // Only ever back to a page of this site.
  const asked = params.get('next') || '';
  const next = /^\/(tree|dashboard)(\/|$)/.test(asked) ? asked : '/dashboard';
  if (user && !busy) return <Navigate to={next} replace />;

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await (signUp ? register(values) : login({ login: values.email, password: values.password }));
      navigate(next, { replace: true });
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  return (
    <Page narrow title={signUp ? 'حساب جديد' : 'دخول'}>
      {!signUp && <p className="mb-4">للمسؤول واللي يعدّلون الشجرة. تبي تشوفها بس؟ ما تحتاج حساب. افتح رابط العائلة اللي وصلك.</p>}
      <form onSubmit={submit} className="space-y-4 rounded-2xl border border-hair bg-white p-5">
        <Notice>{error}</Notice>
        {signUp && <Field label="رمز التسجيل" value={values.signup_code} onChange={set('signup_code')} autoComplete="off" dir="ltr" required />}
        {signUp && <Field label="اسمك" value={values.name} onChange={set('name')} autoComplete="name" required />}
        {signUp
          ? <Field label="البريد الإلكتروني" type="email" value={values.email} onChange={set('email')} autoComplete="email" dir="ltr" required />
          : <LoginField label="اسم المستخدم أو البريد" value={values.email} onChange={set('email')} />}
        <Field
          label="كلمة المرور"
          type="password"
          value={values.password}
          onChange={set('password')}
          autoComplete={signUp ? 'new-password' : 'current-password'}
          hint={signUp ? '٨ أحرف أو أكثر' : undefined}
          minLength={signUp ? 8 : undefined}
          dir="ltr"
          required
        />
        <Button type="submit" disabled={busy} className="w-full">{busy ? 'لحظة…' : signUp ? 'سوّ الحساب' : 'دخول'}</Button>
      </form>
      <p className="mt-6 text-center">
        {signUp
          ? <Link to="/login" className="inline-block p-2 font-bold text-door underline">عندي حساب</Link>
          : <Link to="/register" className="inline-block p-2 font-bold text-door underline">عندي رمز تسجيل وأبي أبدأ شجرة</Link>}
      </p>
    </Page>
  );
}
