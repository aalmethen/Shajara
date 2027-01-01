import { useEffect, useMemo, useRef, useState } from 'react';
import { treesAPI, errorText } from '../../api/client';
import { drawPoster, fontOf, paint, PAGE, printedSize } from '../../lib/poster';
import { saveFile } from '../../lib/share';
import { generationCount, peopleCount } from '../../lib/words';
import Button from '../ui/Button';
import Field, { Notice } from '../ui/Field';
import Sheet from '../ui/Sheet';
import { BottomBar } from './parts';
import WhoAreYou from './WhoAreYou';

const LONG = 420;

/** The same shapes that go into the picture, drawn on the page. */
function PosterView({ poster }) {
  return (
    <svg viewBox={`0 0 ${poster.width} ${poster.height}`} direction="rtl" aria-hidden="true" className="block h-auto w-full">
      {poster.items.map((it, i) => {
        if (it.kind === 'rect') return <rect key={i} x={it.x} y={it.y} width={it.w} height={it.h} rx={it.r} fill={it.fill || 'none'} stroke={it.stroke} strokeWidth={it.sw} />;
        if (it.kind === 'line') return <polyline key={i} points={it.points.map((p) => p.join(',')).join(' ')} fill="none" stroke="#b79a4c" strokeWidth={Math.max(1.5, 1.4 * poster.scale)} />;
        return (
          <text key={i} x={it.x} y={it.y} fontSize={it.size} fontWeight={it.bold ? 700 : 400} fill={it.fill} textAnchor="middle" className={it.font === 'amiri' ? 'font-amiri' : undefined}>{it.text}</text>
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
    const wanted = ['400 20px "Noto Kufi Arabic"', '700 20px "Noto Kufi Arabic"', '700 90px Amiri'];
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
    <section className="mt-6">
      <h2 className="mb-2 font-bold text-gold">صورة الشجرة</h2>
      <button type="button" onClick={onOpenTree} aria-label="افتح الشجرة كاملة" className="block aspect-[2300/1626] w-full overflow-hidden rounded-2xl border border-line bg-white">
        {poster && <PosterView poster={poster} />}
      </button>
      <p className="mt-2 text-sm text-muted">
        الذرية من أول جد، بدون الزوجات وعيال البنات. مقاسها A3{poster && printedSize(poster) < 1.8 ? '، وعائلتكم كبيرة فاطبعها أكبر عشان تنقرا الأسماء' : ''}.
        {role !== 'guest' && ' فيها أسماء العائلة كلها، فأرسلها للعائلة بس.'}
      </p>
      <div className="mt-3"><Notice>{error}</Notice></div>
      <div className="mt-3 flex gap-3 [&>*]:flex-1">
        {canSend && (
          <Button look="outline" disabled={!poster || busy} onClick={() => make((blob, name) => navigator.share({ files: [new File([blob], name, { type: 'image/png' })] }))}>
            أرسل الصورة
          </Button>
        )}
        <Button look="outline" disabled={!poster || busy} onClick={() => make(saveFile)}>{busy ? 'لحظة…' : 'نزّلها للطباعة'}</Button>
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

/** The family's name, its story, who you are, and the whole tree as a picture. */
export default function FrontPage({ tree, family, role, me, canEdit, askWho, onPick, onBrowse, onOpenTree, onShare, onDone }) {
  const [writing, setWriting] = useState(false);
  const [whole, setWhole] = useState(false);
  const story = tree.story || '';
  const short = story.length > LONG && !whole;

  return (
    <>
      <div className="mx-auto max-w-2xl px-4 pt-6 pb-32">
        <div className="text-center">
          <h1 className="font-amiri text-5xl leading-normal font-bold text-gold">{tree.name}</h1>
          <p className="text-muted">{peopleCount(family.persons.length)} · {generationCount(family.generations())}</p>
        </div>

        {story && (
          <section className="mt-5 rounded-2xl border border-line bg-white p-5">
            <h2 className="font-bold text-gold">قصة العائلة</h2>
            <p className="mt-1 text-lg whitespace-pre-line">{short ? `${story.slice(0, story.lastIndexOf(' ', LONG) > 0 ? story.lastIndexOf(' ', LONG) : LONG)}…` : story}</p>
            <div className="-mb-2 flex flex-wrap gap-x-2">
              {short && <Button look="plain" className="-ms-4" onClick={() => setWhole(true)}>اقرأ الباقي</Button>}
              {canEdit && <Button look="plain" className={short ? '' : '-ms-4'} onClick={() => setWriting(true)}>تعديل</Button>}
            </div>
          </section>
        )}
        {!story && canEdit && (
          <button type="button" onClick={() => setWriting(true)} className="mt-5 min-h-15 w-full rounded-2xl border-[1.5px] border-dashed border-gold-line p-4 hover:bg-sand">
            <b className="block text-gold">+ اكتب قصة العائلة</b>
            <span className="text-sm text-muted">ما يشوف هذا المكان إلا المسؤول، لين تكتبها.</span>
          </button>
        )}

        {askWho && <div className="mt-5"><WhoAreYou family={family} onPick={onPick} onSkip={onBrowse} /></div>}

        <Picture family={family} tree={tree} role={role} onOpenTree={onOpenTree} />
      </div>

      <BottomBar>
        <Button onClick={onBrowse}>{me ? `افتح على ${me.first_name}` : 'افتح الشجرة'}</Button>
        <Button look="outline" onClick={onShare}>مشاركة</Button>
      </BottomBar>

      {writing && <StorySheet tree={tree} onDone={onDone} onClose={() => setWriting(false)} />}
    </>
  );
}
