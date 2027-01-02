import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { treesAPI, errorText } from '../api/client';
import { useAuth } from '../contexts/AuthContext';
import { peopleCount, roleName } from '../lib/words';
import Button from '../components/ui/Button';
import Field, { Notice } from '../components/ui/Field';
import Door from '../components/ui/Door';
import Page from '../components/ui/Page';
import Sheet from '../components/ui/Sheet';

export default function Dashboard() {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const [trees, setTrees] = useState(null);
  const [canStart, setCanStart] = useState(false);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    treesAPI.list().then((res) => { setTrees(res.trees); setCanStart(res.canStart !== false); }).catch((err) => { setTrees([]); setError(errorText(err)); });
  }, []);

  const create = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { tree } = await treesAPI.create(name);
      navigate(`/tree/${tree.slug}`);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  return (
    <Page
      title="شجراتي"
      actions={<button type="button" onClick={() => { logout(); navigate('/'); }} className="min-h-11 rounded-lg px-3 font-bold text-glow">خروج</button>}
    >
      {!adding && <Notice>{error}</Notice>}
      {trees === null && <p role="status" className="text-muted">لحظة…</p>}
      <ul className="space-y-3">
        {trees?.map((tree) => (
          <li key={tree.id}>
            <Link to={`/tree/${tree.slug}`} className="flex items-center justify-between gap-3 rounded-2xl border-[1.5px] border-edge bg-white p-4 hover:bg-peach">
              <Door small onLight className="size-10.5" />
              <span className="min-w-0 flex-1"><b className="block font-title text-[1.3125rem] leading-normal break-words">{tree.name}</b><span className="text-sm text-muted">{peopleCount(tree.person_count)}</span></span>
              <span className="shrink-0 rounded-full bg-peach px-3 py-1 text-sm font-bold text-door">{roleName(tree.role)}</span>
            </Link>
          </li>
        ))}
      </ul>
      {trees?.length === 0 && !error && <p className="mb-2 text-lg text-muted">ما عندك شجرة للحين.</p>}
      {canStart && <Button look={trees.length ? 'outline' : 'primary'} className="mt-4 w-full" onClick={() => setAdding(true)}>+ شجرة جديدة</Button>}

      {adding && (
        <Sheet title="شجرة جديدة" onClose={() => setAdding(false)}>
          <form onSubmit={create} className="space-y-4">
            <Notice>{error}</Notice>
            <Field label="اسم الشجرة" value={name} onChange={(e) => setName(e.target.value)} placeholder="عائلة الفلاني" maxLength={120} autoFocus required />
            <p className="text-muted">محد يشوفها إلا اللي ترسل له رابط العائلة.</p>
            <Button type="submit" disabled={busy || !name.trim()} className="w-full">ابدأ</Button>
          </form>
        </Sheet>
      )}
    </Page>
  );
}
