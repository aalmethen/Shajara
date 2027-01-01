import { Link } from 'react-router-dom';
import Door from './Door';

/** The plain frame around the pages that aren't a tree. */
export default function Page({ title, actions, children, narrow }) {
  return (
    <div className="min-h-dvh">
      <header className="on-door bg-door text-white">
        <div className="mx-auto flex min-h-16 max-w-3xl items-center justify-between gap-3 px-4">
          <Link to="/" className="flex min-h-11 items-center gap-2.5 font-title text-xl font-bold whitespace-nowrap"><Door small className="size-9" />شجرة العائلة</Link>
          <div className="flex gap-1">{actions}</div>
        </div>
        <div className="studs" />
      </header>
      <main className={`mx-auto px-4 py-6 ${narrow ? 'max-w-md' : 'max-w-3xl'}`}>
        {title && <h1 className="mb-4 font-title text-[1.75rem] font-bold text-door">{title}</h1>}
        {children}
      </main>
    </div>
  );
}
