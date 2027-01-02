/* Small pieces the tree's screens share. */
import { useState } from 'react';
import Button from '../ui/Button';

/** A name on an arched tile, like the top of the door. */
const TILE = 'min-h-15 w-full min-w-0 rounded-[24px_24px_8px_8px] px-3 py-2 text-center transition-colors hover:bg-peach';

export function PersonCard({ person, note, onOpen, strong }) {
  return (
    <button type="button" onClick={() => onOpen(person)} className={`${TILE} ${strong ? 'border-2 border-door bg-peach' : 'border-[1.5px] border-edge bg-white'}`}>
      <span className="block text-[1.0625rem] leading-normal font-bold break-words">{person.first_name}</span>
      {note && <span className="block text-sm leading-snug text-muted">{note}</span>}
    </button>
  );
}

export const AddTile = ({ children, onClick }) => (
  <button type="button" onClick={onClick} className={`${TILE} border-[1.5px] border-dashed border-door bg-white font-bold text-door`}>{children}</button>
);

export const Grid = ({ children }) => <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{children}</div>;

export const PageTitle = ({ children }) => <h1 className="font-title text-[1.75rem] leading-relaxed font-bold text-door">{children}</h1>;

export function Section({ title, children }) {
  return (
    <section className="mt-5">
      <h2 className="mb-2 font-bold text-door">{title}</h2>
      {children}
    </section>
  );
}

/** Room under a page so its last line clears the tabs. */
export const PAGE = 'mx-auto max-w-2xl px-4 pb-[calc(var(--tabs)+2rem)]';

export function CopyButton({ text, look = 'plain', className, children }) {
  const [state, setState] = useState('');
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setState('done'); setTimeout(() => setState(''), 2000); } catch { setState('refused'); }
  };
  return (
    <>
      <Button look={look} className={className} onClick={copy}>{state === 'done' ? 'انتسخ' : children}</Button>
      {state === 'refused' && <p role="status" className="my-2 text-sm">ما قدرنا ننسخه. انسخه بيدك: <span dir="ltr" className="inline-block rounded-lg bg-peach px-2 break-all select-all">{text}</span></p>}
    </>
  );
}
