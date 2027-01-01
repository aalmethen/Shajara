import { useEffect, useMemo, useRef, useState } from 'react';
import { treesAPI, errorText } from '../../api/client';
import { drawPoster, fontOf, paint, PAGE, printedSize } from '../../lib/poster';
import { saveFile } from '../../lib/share';
import { generationCount, peopleCount } from '../../lib/words';
import Button from '../ui/Button';
import { Hero } from '../ui/Door';
import Field, { Notice } from '../ui/Field';
import Sheet from '../ui/Sheet';
import WhoAreYou, { Welcome } from './WhoAreYou';

/** The same shapes that go into the picture, drawn on the page. */
function PosterView({ poster }) {
  return (
    <svg viewBox={`0 0 ${poster.width} ${poster.height}`} direction="rtl" aria-hidden="true" className="block h-auto w-full">
      {poster.items.map((it, i) => {
        if (it.kind === 'rect') return <rect key={i} x={it.x} y={it.y} width={it.w} height={it.h} rx={it.r} fill={it.fill || 'none'} stroke={it.stroke} strokeWidth={it.sw} />;
        if (it.kind === 'line') return <polyline key={i} points={it.points.map((p) => p.join(',')).join(' ')} fill="none" stroke="#0d5459" strokeWidth={Math.max(1.5, 1.4 * poster.scale)} />;
        if (it.kind === 'path') return <path key={i} d={it.d} fill={it.fill} transform={`translate(${it.x} ${it.y}) scale(${it.k})`} />;
        return (
          <text key={i} x={it.x} y={it.y} fontSize={it.size} fontWeight={it.bold ? 700 : 400} fill={it.fill} textAnchor="middle" className={it.font === 'title' ? 'font-title' : undefined}>{it.text}</text>
        );
      })}
    </svg>
  );
}

/** Draws once the page's fonts are in, so names are measured and written in the right letters. */
function usePoster(family, tree) {
  const [fonts, setFonts] = useState('waiting');
  useEffect(() => {
    let here = true;
    const wanted = ['400 20px Alexandria', '700 20px Alexandria', '700 90px "El Messiri"'];
    // On a slow line, draw with what the phone has, then again when the letters arrive.
    const timer = setTimeout(() => setFonts((now) => (now === 'waiting' ? 'late' : now)), 4000);
    Promise.all(wanted.map((f) => document.fonts?.load(f, 'عائلة'))).catch(() => {}).then(() => here && setFonts('in'));
    return () => { here = false; clearTimeout(timer); };
  }, []);

  return useMemo(() => {
    if (fonts === 'waiting') return null;
    const ctx = document.createElement('canvas').getContext('2d');
    const measure = ctx ? (text, size) => { ctx.font = fontOf({ size, bold: true }); return ctx.measureText(text).width; } : undefined;
    const when = new Intl.DateTimeFormat('ar-KW-u-nu-arab-ca-gregory', { month: 'long', year: 'numeric' }).format(new Date());
    return drawPoster({ family, rootId: family.rootId, name: tree.name, story: tree.story, when, measure });
  }, [family, tree, fonts]);
}

function Picture({ family, tree, role, onOpenTree }) {
  const poster = usePoster(family, tree);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const canSend = useMemo(() => {
    try { return !!navigator.canShare?.({ files: [new File(['x'], 'x.png', { type: 'image/png' })] }); } catch { return false; }
  }, []);

  const ready = useRef(null); // the last picture made, and what it was made from
  const make = async (handOver) => {
    setBusy(true);
    setError('');
    try {
      if (ready.current?.poster !== poster) {
        const canvas = Object.assign(document.createElement('canvas'), { width: PAGE.width * 2, height: PAGE.height * 2 });
        const ctx = canvas.getContext('2d');
        ctx.scale(2, 2);
        paint(ctx, poster);
        const blob = await new Promise((done) => { canvas.toBlob(done, 'image/png'); });
        if (!blob) throw new Error('no picture');
        ready.current = { poster, blob };
      }
      await handOver(ready.current.blob, `${tree.name}.png`);
    } catch (err) {
      // Closing the phone's share sheet is not a failure. A slow phone can forget the tap while the picture is being made.
      if (err.name === 'NotAllowedError' && ready.current?.poster === poster) setError('الصورة جاهزة. اضغط «أرسل الصورة» مرة ثانية.');
      else if (err.name !== 'AbortError') setError('ما قدرنا نجهز الصورة. جرّب مرة ثانية');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="min-w-0 rounded-2xl border border-hair bg-white p-4">
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold">صورة الشجرة</h2>
        <Button look="plain" onClick={onOpenTree} className="-me-3 max-lg:hidden">افتحها كاملة</Button>
      </div>
      <button type="button" onClick={onOpenTree} aria-label="افتح الشجرة كاملة" className="block aspect-[2300/1626] w-full overflow-hidden rounded-[10px] border border-hair bg-page">
        {poster && <PosterView poster={poster} />}
      </button>
      <p className="mt-2 text-sm text-muted">
        الذرية من أول جد، بدون الزوجات وعيال البنات. مقاسها A3{poster && printedSize(poster) < 1.8 ? '، وعائلتكم كبيرة فاطبعها أكبر عشان تنقرا الأسماء' : ''}.
        {role !== 'guest' && ' فيها أسماء العائلة كلها، فأرسلها للعائلة بس.'}
      </p>
      <div className="mt-3 empty:hidden"><Notice>{error}</Notice></div>
      <div className="mt-3 flex flex-row-reverse justify-end gap-3 max-lg:[&>*]:flex-1">
        {canSend && (
          <Button look="outline" disabled={!poster || busy} onClick={() => make((blob, name) => navigator.share({ files: [new File([blob], name, { type: 'image/png' })] }))}>
            أرسل الصورة
          </Button>
        )}
        <Button disabled={!poster || busy} onClick={() => make(saveFile)}>{busy ? 'لحظة…' : 'نزّلها للطباعة'}</Button>
      </div>
    </section>
  );
}

function StorySheet({ tree, onDone, onClose }) {
  const [story, setStory] = useState(tree.story || '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await treesAPI.update(tree.id, { story });
      await onDone({ text: story.trim() ? 'انحفظت القصة' : 'انشالت القصة' });
      onClose();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };
  return (
    <Sheet title="قصة العائلة" onClose={onClose}>
      <form onSubmit={save} className="space-y-4">
        <Notice>{error}</Notice>
        <Field
          label="القصة"
          hint="من وين العائلة، ومتى استقرت، وشنو تحبون العيال يعرفونه. تطلع للعائلة بس، وتنطبع مع صورة الشجرة."
          multiline
          rows={9}
          maxLength={2000}
          value={story}
          onChange={(e) => setStory(e.target.value)}
          autoFocus
        />
        <Button type="submit" disabled={busy || story.trim() === (tree.story || '')} className="w-full">حفظ</Button>
      </form>
    </Sheet>
  );
}

/** The story, short enough on a phone that the rest of the page still shows. */
function Story({ text, canEdit, onEdit }) {
  const [whole, setWhole] = useState(false);
  const [room] = useState(() => (window.matchMedia?.('(min-width: 64rem)').matches ? 420 : 90));
  const cut = !whole && text.length > room * 1.3;
  const end = text.lastIndexOf(' ', room);
  return (
    <section className="rounded-2xl border border-hair bg-white px-4.5 pt-2.5 pb-2">
      <h2 className="font-bold text-door">قصة العائلة</h2>
      <p className="whitespace-pre-line lg:text-[1.0625rem]">{cut ? `${text.slice(0, end > 0 ? end : room).trimEnd()}…` : text}</p>
      <div className="-ms-4 flex flex-wrap gap-x-2">
        {cut && <Button look="plain" onClick={() => setWhole(true)}>اقرأ الباقي</Button>}
        {canEdit && <Button look="plain" onClick={onEdit}>تعديل</Button>}
      </div>
    </section>
  );
}

/** Who you are, the family's story, and the whole tree as a picture. */
export default function FrontPage({ tree, family, role, me, canEdit, askWho, actions, notice, onPick, onForget, onBrowse, onOpenTree, onDone }) {
  const [writing, setWriting] = useState(false);

  return (
    <>
      <Hero className="lg:hidden" title={tree.name} text={`${peopleCount(family.persons.length)} · ${generationCount(family.generations())}`} actions={actions} />
      <h1 className="sr-only max-lg:hidden">{tree.name}</h1>
      <div className="mx-auto grid max-w-2xl gap-3 px-4 pt-4 pb-[calc(var(--tabs)+2rem)] lg:max-w-[75rem] lg:grid-cols-[19fr_30fr] lg:items-start lg:gap-6 lg:pt-7">
        <div className="grid min-w-0 gap-3 lg:gap-4.5">
          {notice}
          {me && <Welcome me={me} onMine={onBrowse} onForget={onForget} />}
          {askWho && <WhoAreYou family={family} onPick={onPick} onSkip={onBrowse} />}
          {tree.story && <Story text={tree.story} canEdit={canEdit} onEdit={() => setWriting(true)} />}
          {!tree.story && canEdit && (
            <button type="button" onClick={() => setWriting(true)} className="min-h-15 w-full rounded-2xl border-[1.5px] border-dashed border-door p-4 hover:bg-peach">
              <b className="block text-door">+ اكتب قصة العائلة</b>
              <span className="text-sm text-muted">ما يشوف هذا المكان إلا المسؤول، لين تكتبها.</span>
            </button>
          )}
          <Button look="outline" onClick={onOpenTree} className="w-full lg:hidden">الشجرة كاملة</Button>
        </div>
        <Picture family={family} tree={tree} role={role} onOpenTree={onOpenTree} />
      </div>

      {writing && <StorySheet tree={tree} onDone={onDone} onClose={() => setWriting(false)} />}
    </>
  );
}
