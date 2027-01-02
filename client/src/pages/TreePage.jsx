import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { treesAPI, errorText } from '../api/client';
import { findKinship } from '../lib/kinship';
import { useMe, useTree } from '../hooks/useTree';
import { saveFile } from '../lib/share';
import { peopleCount } from '../lib/words';
import Button from '../components/ui/Button';
import { Hero } from '../components/ui/Door';
import { Loading, Toast } from '../components/ui/Status';
import CodeGate from '../components/tree/CodeGate';
import { DeletePerson, EditMarriage } from '../components/tree/ConfirmSheets';
import FrontPage from '../components/tree/FrontPage';
import FullTree from '../components/tree/FullTree';
import ImportSheet from '../components/tree/ImportSheet';
import KinshipView from '../components/tree/KinshipView';
import { Grid, PAGE, PageTitle, PersonCard } from '../components/tree/parts';
import { AddPerson, EditPerson } from '../components/tree/PersonForm';
import PersonSearch from '../components/tree/PersonSearch';
import PersonView from '../components/tree/PersonView';
import ShareView from '../components/tree/ShareView';
import Tabs from '../components/tree/Tabs';
import TreeHeader, { MoreMenu, SearchButton } from '../components/tree/TreeHeader';
import WhoAreYou from '../components/tree/WhoAreYou';

export default function TreePage() {
  const { slug } = useParams();
  return <OneTree key={slug} slug={slug} />;
}

function OneTree({ slug }) {
  const [state, load] = useTree(slug);
  const [meId, setMe] = useMe(slug);
  const [params, setParams] = useSearchParams(); // in the address, so the phone's back button works
  const [sheet, setSheet] = useState(null);
  // Someone an invite has just let in is told what they can do now.
  const { state: arrived, pathname } = useLocation();
  const navigate = useNavigate();
  const [toast, setToast] = useState(() => (arrived?.invitedTo ? {
    text: arrived.invitedTo === 'admin' ? 'أنت الحين مسؤول عن الشجرة. إدارتها من «مشاركة»' : 'تقدر تعدّل الحين. افتح أي شخص واضغط «تعديل»',
  } : null));
  // Said once: a page that reloads later doesn't say it again.
  useEffect(() => { if (arrived?.invitedTo) navigate(pathname, { replace: true }); }, [arrived, pathname, navigate]);

  const { status, tree, family, role, preview } = state;
  // A name that only came from a link is not put on the browser's tab.
  const name = tree?.name || (status === 'loading' ? '' : state.name);
  useEffect(() => { if (name) document.title = name; }, [name]);

  const at = params.get('p');
  // A first visit starts on the family's own page; after that the tree opens on you.
  const settled = at || family?.get(meId) || ((role === 'admin' || role === 'editor') && family?.persons.length < 5);
  let view = params.get('v') || (settled ? 'person' : 'home');
  // The question is only for someone who hasn't answered it, and never for the admin looking as a guest.
  if (view === 'me' && family) view = preview ? 'home' : family.get(meId) ? 'person' : 'me';

  const address = params.toString();
  const page = useRef(null);
  useEffect(() => {
    window.scrollTo(0, 0);
    // What was tapped may be gone with its screen; start the keyboard and screen readers at the top of the new one.
    if (document.activeElement === document.body) page.current?.focus({ preventScroll: true });
  }, [address, view]);

  const closeToast = useCallback(() => setToast(null), []);

  if (status === 'loading') return <Loading name={state.name} onRetry={load} />;
  if (status === 'locked') return <CodeGate slug={slug} name={state.name} oldLink={state.oldLink} onOpen={load} />;
  if (status === 'error') {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 px-5 text-center">
        <p className="text-lg">{state.message}</p>
        <Button onClick={() => load()}>جرّب مرة ثانية</Button>
        <Link to="/" className="p-2 font-bold text-door underline">الصفحة الرئيسية</Link>
      </main>
    );
  }

  const isAdmin = role === 'admin';
  const canEdit = isAdmin || role === 'editor'; // people and marriages
  const me = preview ? null : family.get(meId);
  const root = family.get(family.rootId);
  const person = family.get(at) || me || root;

  const go = (next, options) => {
    if (new URLSearchParams(next).toString() === address) window.scrollTo(0, 0); // the tab you are already on
    else setParams(next, options);
  };
  const openPerson = (p) => go({ p: p.id });
  const openTree = () => go({ v: 'tree', p: person.id });
  const openKinship = (a, b) => go({ v: 'kin', ...(a ? { a: a.id } : {}), ...(b ? { b: b.id } : {}) });
  const chooseMe = (p) => { setMe(p.id); go({ p: p.id }, { replace: view === 'me' }); };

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
        <Hero title={tree.name} />
        <main className="mx-auto flex max-w-md flex-col items-center gap-4 px-5 pt-8 text-center">
          {canEdit ? (
            <>
              <p className="text-lg text-muted">ابدأ بأكبر جد تعرفه، وبعدها ضيف عياله واحد واحد.</p>
              <Button className="w-full" onClick={() => setSheet({ type: 'add' })}>+ أول شخص</Button>
              {isAdmin && <Button look="plain" onClick={() => setSheet({ type: 'import' })}>عندي القائمة في ملف</Button>}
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

  const unlinked = canEdit ? family.unlinkedFrom(root.id) : [];
  // What everyone needs is in the tabs; this is only for those with an account.
  const menu = preview ? [] : [
    ...(isAdmin ? [
      { label: 'إضافة من ملف', onClick: () => setSheet({ type: 'import' }) },
      { label: 'نسخة احتياطية', onClick: () => backup('json') },
      { label: 'قائمة لإكسل', onClick: () => backup('csv') },
    ] : []),
    ...(canEdit ? [{ label: 'شجراتي', to: '/dashboard' }] : []),
  ];
  const tabs = [
    { id: 'home', label: 'العائلة', onClick: () => go({ v: 'home' }) },
    // The admin looking at the guest's view is not one of the people in it.
    ...(preview ? [] : [{ id: 'me', label: 'أنا', onClick: () => (me ? openPerson(me) : go({ v: 'me' })) }]),
    { id: 'kin', label: 'القرابة', onClick: () => openKinship(me, null) },
    { id: 'share', label: 'مشاركة', onClick: () => go({ v: 'share' }) },
  ];
  const tab = { home: 'home', tree: 'home', me: 'me', kin: 'kin', share: 'share', person: me && person.id === me.id ? 'me' : '' }[view];
  const openSearch = () => go({ v: 'search' });

  const a = family.get(params.get('a')), b = family.get(params.get('b'));
  const kin = view === 'kin' && a && b ? findKinship(family, a, b) : null;

  const notice = role === 'guest' && !preview && (
    <button type="button" onClick={() => go({ v: 'code' })} className="w-full rounded-btn border-[1.5px] border-door bg-peach px-4 py-3 text-start">
      {state.oldLink ? 'هذا الرابط قديم، فبعض الأسماء مخفية. اطلب الرابط الجديد، أو ' : 'بعض الأسماء مخفية. من العائلة؟ '}<b className="underline">اكتب رمز العائلة</b>
    </button>
  );

  return (
    <>
    <div ref={page} tabIndex={-1} className={`outline-none ${view === 'tree' ? 'flex h-dvh flex-col pb-(--tabs)' : 'min-h-dvh'}`}>
      {preview && (
        <div className="on-door flex items-center justify-between gap-3 bg-ink px-4 py-1 text-white">
          <span>هذا اللي يشوفه الضيف</span>
          <button type="button" onClick={() => load()} className="min-h-11 rounded-lg px-3 font-bold text-glow underline">رجوع</button>
        </div>
      )}
      <TreeHeader
        tree={tree}
        family={family}
        me={me}
        items={menu}
        tabs={<Tabs inHeader tabs={tabs} at={tab} />}
        phone={view !== 'home' && !kin}
        onPick={openPerson}
        onHome={() => go({ v: 'home' })}
        onSearch={view === 'search' ? null : openSearch}
      />

      {view === 'home' && (
        <FrontPage
          tree={tree}
          family={family}
          role={role}
          me={me}
          canEdit={isAdmin && !preview}
          askWho={!me && !preview}
          notice={notice}
          actions={<>{(me || preview) && <SearchButton compact onClick={openSearch} />}<MoreMenu items={menu} /></>}
          onPick={chooseMe}
          onForget={() => setMe(null)}
          onBrowse={() => openPerson(me || root)}
          onOpenTree={openTree}
          onDone={done}
        />
      )}
      {view === 'me' && (
        <div className={`${PAGE} pt-4`}>
          <h1 className="sr-only">{tree.name}</h1>
          <WhoAreYou family={family} onPick={chooseMe} onSkip={() => openPerson(root)} />
        </div>
      )}
      {view === 'search' && (
        <div className={`${PAGE} pt-3.5`}>
          <h1 className="sr-only">ابحث بالشجرة</h1>
          <PersonSearch family={family} me={me} onPick={openPerson} label="ابحث بالشجرة" hideLabel placeholder="الاسم، أو القرابة" autoFocus page />
          <p className="mt-4 text-center text-muted">تقدر تكتب القرابة بعد، مثل: «زوجة أحمد» أو «عيال بدر».</p>
        </div>
      )}
      {view === 'tree' && <FullTree family={family} rootId={root.id} focus={person} me={me} onOpen={openPerson} />}
      {view === 'kin' && <KinshipView family={family} tree={tree} a={a} b={b} kin={kin} me={me} onChange={openKinship} onOpen={openPerson} />}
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
        <div className={`${PAGE} pt-4`}>
          <PageTitle>غير مربوطين بالشجرة</PageTitle>
          <p className="mt-1 mb-4">افتح الشخص، واختر أبوه أو أمه من «تعديل»، أو أضفه كزوج أو زوجة.</p>
          <Grid>{unlinked.map((p) => <PersonCard key={p.id} person={p} note={family.familyNameOf(p)} onOpen={openPerson} />)}</Grid>
        </div>
      )}
      {view === 'person' && (
        <>
          {notice && <div className="mx-auto max-w-2xl px-4 pt-3">{notice}</div>}
          {unlinked.length > 0 && (
            <div className="mx-auto max-w-2xl px-4 pt-4">
              <button type="button" onClick={() => go({ v: 'unlinked' })} className="w-full rounded-btn border-[1.5px] border-door bg-peach px-4 py-3 text-start">
                فيه {peopleCount(unlinked.length)} غير مربوطين بالشجرة. <b className="underline">شوفهم</b>
              </button>
            </div>
          )}
          <PersonView
            family={family}
            person={person}
            me={me}
            canEdit={canEdit && !preview}
            onOpen={openPerson}
            onAdd={(relation, partner) => setSheet({ type: 'add', relation, of: person, partner })}
            onEdit={() => setSheet({ type: 'edit' })}
            onMarriage={(marriage) => setSheet({ type: 'marriage', marriage })}
            onKinship={() => (me?.id === person.id ? openKinship(me, null) : openKinship(me, person))}
            onSetMe={() => chooseMe(person)}
            onOpenTree={openTree}
          />
        </>
      )}
    </div>
    <Tabs tabs={tabs} at={tab} />
    {extras}
    </>
  );
}
