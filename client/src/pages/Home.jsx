import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { inviteIn, keyIn, linkHash, nameIn, readTreeLink } from '../lib/share';
import Button from '../components/ui/Button';
import Field, { Notice } from '../components/ui/Field';
import Page from '../components/ui/Page';

export default function Home() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [link, setLink] = useState('');
  const [error, setError] = useState('');

  const open = (e) => {
    e.preventDefault();
    const invite = inviteIn(link);
    if (invite) { navigate(`/invite#t=${invite}`); return; }
    const slug = readTreeLink(link);
    const key = keyIn(link);
    if (slug) navigate(`/tree/${encodeURIComponent(slug)}${key && linkHash(key, nameIn(link))}`);
    else setError('هذا مو رابط شجرة. انسخ الرابط كامل من الرسالة.');
  };

  return (
    <Page narrow>
      <h1 className="font-title text-4xl leading-relaxed font-bold text-door">شجرة عائلتكم، للعائلة بس</h1>
      <p className="mt-2 mb-6 text-lg">افتح الرابط اللي وصلك بالواتساب، اختر اسمك، وشوف شلون يقرب لك أي شخص.</p>
      <form onSubmit={open} className="space-y-4 rounded-2xl border border-hair bg-white p-5">
        <Notice>{error}</Notice>
        <Field label="رابط الشجرة" value={link} onChange={(e) => setLink(e.target.value)} placeholder="الصق الرابط هني" dir="auto" autoComplete="off" required />
        <Button type="submit" className="w-full">افتح الشجرة</Button>
      </form>
      <p className="mt-8 text-center">
        <Link to={user ? '/dashboard' : '/login'} className="inline-block p-2 font-bold text-door underline">{user ? 'شجراتي' : 'دخول للي عندهم حساب'}</Link>
      </p>
    </Page>
  );
}
