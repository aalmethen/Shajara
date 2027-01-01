import { useCallback, useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { treesAPI, errorText } from '../api/client';
import { useMe, useTree } from '../hooks/useTree';
import { saveFile } from '../lib/share';
import { peopleCount } from '../lib/words';
import Button from '../components/ui/Button';
import { Loading, Toast } from '../components/ui/Status';
import CodeGate from '../components/tree/CodeGate';
import { DeletePerson, EditMarriage } from '../components/tree/ConfirmSheets';
import FrontPage from '../components/tree/FrontPage';
import FullTree from '../components/tree/FullTree';
import ImportSheet from '../components/tree/ImportSheet';
import KinshipView from '../components/tree/KinshipView';
import { Grid, PersonCard } from '../components/tree/parts';
import { AddPerson, EditPerson } from '../components/tree/PersonForm';
import PersonView from '../components/tree/PersonView';
import ShareView from '../components/tree/ShareView';
import TreeHeader from '../components/tree/TreeHeader';

export default function TreePage() {
  const { slug } = useParams();
  return <OneTree key={slug} slug={slug} />;
}

function OneTree({ slug }) {
  const [state, load] = useTree(slug);
  const [meId, setMe] = useMe(slug);
  const [params, setParams] = useSearchParams(); // in the address, so the phone's back button works
  const [sheet, setSheet] = useState(null);
  const [toast, setToast] = useState(null);

  const { status, tree, family, role, preview } = state;
  const name = tree?.name || state.name;
  useEffect(() => { if (name) document.title = name; }, [name]);

  const at = params.get('p');
  // A first visit starts on the family's own page; after that the tree opens on you.
  const settled = at || family?.get(meId) || (role === 'admin' && family?.persons.length < 5);
  const view = params.get('v') || (settled ? 'person' : 'home');
  useEffect(() => { window.scrollTo(0, 0); }, [view, at]);

  const closeToast = useCallback(() => setToast(null), []);

  if (status === 'loading') return <Loading />;
  if (status === 'locked') return <CodeGate slug={slug} name={state.name} oldLink={state.oldLink} onOpen={load} />;
  if (status === 'error') {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 px-5 text-center">
        <p className="text-lg">{state.message}</p>
        <Button onClick={() => load()}>جرّب مرة ثانية</Button>
        <Link to="/" className="p-2 text-gold underline">الصفحة الرئيسية</Link>
      </main>
    );
  }

  const isAdmin = role === 'admin';
  const me = preview ? null : family.get(meId);
  const root = family.get(family.rootId);
  const person = family.get(at) || me || root;

  const go = (next) => setParams(next);
  const openPerson = (p) => go({ p: p.id });
  const openView = (v) => go(v === 'person' ? { p: person.id } : { v, p: person.id });
  const openKinship = (a, b) => go({ v: 'kin', ...(a ? { a: a.id } : {}), ...(b ? { b: b.id } : {}) });
  const chooseMe = (p) => { setMe(p.id); openPerson(p); };

  const done = async (change) => {
    // Stay on this person: a small tree that grows past a few people would otherwise move to its front page.
    if (view === 'person' && person && !at) setParams({ p: person.id }, { replace: true });
    await load();
    setToast(change);
  };
  const undo = async () => {
    const { changeId } = toast;
    setToast(null);
    try {
      await treesAPI.undo(tree.id, changeId);
      await load();
      setToast({ text: 'رجعت مثل ما كانت' });
    } catch (err) {
      setToast({ text: errorText(err) });
    }
  };
  const backup = async (format) => {
    try {
      const day = new Date().toISOString().slice(0, 10);
      saveFile(await treesAPI.export(tree.id, format), `${tree.name}-${day}.${format}`);
    } catch {
      setToast({ text: 'ما قدرنا ننزّل الملف. جرّب مرة ثانية' });
    }
  };

  const sheets = { tree, family, onDone: done, onClose: () => setSheet(null) };
  // Kept in the same place on every screen, so an open form survives the page changing behind it.
  const extras = (
    <>
      {sheet?.type === 'add' && <AddPerson {...sheets} relation={sheet.relation} of={sheet.of} partner={sheet.partner} />}
      {sheet?.type === 'edit' && <EditPerson {...sheets} person={person} onDelete={() => setSheet({ type: 'delete' })} />}
      {sheet?.type === 'delete' && (
        <DeletePerson
          {...sheets}
          person={person}
          onDone={async (change) => {
            const next = family.father(person) || family.mother(person) || family.childrenOf(person)[0] || family.marriagesOf(person)[0]?.spouse;
            if (me?.id === person.id) setMe(null);
            await done(change);
            go(next ? { p: next.id } : {});
          }}
        />
      )}
      {sheet?.type === 'marriage' && <EditMarriage {...sheets} marriage={sheet.marriage} />}
      {sheet?.type === 'import' && <ImportSheet {...sheets} />}
      <Toast toast={sheet ? null : toast} onUndo={undo} onClose={closeToast} />
    </>
  );

  if (!person) {
    return (
      <>
        <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 px-5 text-center">
          <h1 className="text-3xl font-bold">{tree.name}</h1>
          {isAdmin ? (
            <>
              <p className="text-lg text-muted">ابدأ بأكبر جد تعرفه، وبعدها ضيف عياله واحد واحد.</p>
              <Button className="w-full" onClick={() => setSheet({ type: 'add' })}>+ أول شخص</Button>
              <Button look="plain" onClick={() => setSheet({ type: 'import' })}>عندي القائمة في ملف</Button>
            </>
          ) : <p className="text-lg text-muted">الشجرة فاضية للحين. كلّم مسؤول الشجرة.</p>}
        </main>
        {extras}
      </>
    );
  }

  if (view === 'code' && role === 'guest' && !preview) {
    return <CodeGate slug={slug} name={tree.name} text="اكتب الرمز وشوف الشجرة كاملة" onOpen={async () => { await load(); go({}); }} />;
  }

  const unlinked = isAdmin ? family.unlinkedFrom(root.id) : [];
  const menu = [
    { label: 'صفحة العائلة', onClick: () => go({ v: 'home' }) },
    { label: 'مشاركة الشجرة', onClick: () => go({ v: 'share' }) },
    me
      ? { label: `أنا مو ${me.first_name}`, onClick: () => { setMe(null); go({ v: 'home' }); } }
      : { label: 'منو أنا بالشجرة؟', onClick: () => go({ v: 'home' }) },
    ...(isAdmin ? [
      { label: 'إضافة من ملف', onClick: () => setSheet({ type: 'import' }) },
      { label: 'نسخة احتياطية', onClick: () => backup('json') },
      { label: 'قائمة لإكسل', onClick: () => backup('csv') },
      { label: 'شجراتي', to: '/dashboard' },
    ] : []),
  ];
  const a = family.get(params.get('a')), b = family.get(params.get('b'));

  return (
    <>
    <div className={view === 'tree' ? 'flex h-dvh flex-col' : 'min-h-dvh'}>
      {preview && (
        <div className="flex items-center justify-between gap-3 bg-gold px-4 py-1 text-white">
          <span>هذا اللي يشوفه الضيف</span>
          <button type="button" onClick={() => load()} className="min-h-11 rounded-lg px-3 font-bold underline">رجوع</button>
        </div>
      )}
      <TreeHeader tree={tree} family={family} me={me} view={view} items={preview ? [] : menu} onPick={openPerson} onView={openView} />

      {(view === 'person' || view === 'home') && role === 'guest' && !preview && (
        <div className="mx-auto max-w-2xl px-4 pt-4">
          <button type="button" onClick={() => go({ v: 'code' })} className="w-full rounded-xl border border-gold-line bg-sand px-4 py-3 text-start">
            {state.oldLink ? 'هذا الرابط قديم، فبعض الأسماء مخفية. اطلب الرابط الجديد، أو ' : 'بعض الأسماء مخفية. من العائلة؟ '}<b className="underline">اكتب رمز العائلة</b>
          </button>
        </div>
      )}
      {view === 'home' && (
        <FrontPage
          tree={tree}
          family={family}
          role={role}
          me={me}
          canEdit={isAdmin && !preview}
          askWho={!me && !preview}
          onPick={chooseMe}
          onBrowse={() => openPerson(me || root)}
          onOpenTree={() => openView('tree')}
          onShare={() => go({ v: 'share' })}
          onDone={done}
        />
      )}
      {view === 'tree' && <FullTree family={family} rootId={root.id} focus={person} me={me} onOpen={openPerson} />}
      {view === 'kin' && <KinshipView family={family} tree={tree} a={a} b={b} me={me} onChange={openKinship} onOpen={openPerson} />}
      {view === 'share' && (
        <ShareView
          tree={tree}
          role={role}
          familyCode={state.familyCode}
          familyKey={state.familyKey}
          onChanged={load}
          onPreview={() => { load({ asGuest: true }); go({ v: 'home' }); }}
        />
      )}
      {view === 'unlinked' && (
        <div className="mx-auto max-w-2xl px-4 py-5">
          <h1 className="text-2xl font-bold">غير مربوطين بالشجرة</h1>
          <p className="mt-1 mb-4">افتح الشخص، واختر أبوه أو أمه من «تعديل»، أو أضفه كزوج أو زوجة.</p>
          <Grid>{unlinked.map((p) => <PersonCard key={p.id} person={p} note={family.familyNameOf(p)} onOpen={openPerson} />)}</Grid>
        </div>
      )}
      {view === 'person' && (
        <>
          {unlinked.length > 0 && (
            <div className="mx-auto max-w-2xl px-4 pt-4">
              <button type="button" onClick={() => go({ v: 'unlinked' })} className="w-full rounded-xl border border-gold-line bg-sand px-4 py-3 text-start">
                فيه {peopleCount(unlinked.length)} غير مربوطين بالشجرة. <b className="underline">شوفهم</b>
              </button>
            </div>
          )}
          <PersonView
            family={family}
            person={person}
            me={me}
            canEdit={isAdmin && !preview}
            onOpen={openPerson}
            onAdd={(relation, partner) => setSheet({ type: 'add', relation, of: person, partner })}
            onEdit={() => setSheet({ type: 'edit' })}
            onMarriage={(marriage) => setSheet({ type: 'marriage', marriage })}
            onKinship={() => (me?.id === person.id ? openKinship(me, null) : openKinship(me, person))}
            onSetMe={() => chooseMe(person)}
            onShare={() => go({ v: 'share' })}
          />
        </>
      )}
    </div>
    {extras}
    </>
  );
}
