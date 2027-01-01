import { Link } from 'react-router-dom';

/** The plain frame around the pages that aren't a tree. */
export default function Page({ title, actions, children, narrow }) {
  return (
    <div className="min-h-dvh">
      <header className="bg-ink text-white">
        <div className="mx-auto flex min-h-16 max-w-3xl items-center justify-between gap-3 px-4">
          <Link to="/" className="text-xl font-bold">شجرة العائلة</Link>
          <div className="flex gap-1">{actions}</div>
        </div>
      </header>
      <main className={`mx-auto px-4 py-8 ${narrow ? 'max-w-md' : 'max-w-3xl'}`}>
        {title && <h1 className="mb-5 text-2xl font-bold">{title}</h1>}
        {children}
      </main>
    </div>
  );
}
