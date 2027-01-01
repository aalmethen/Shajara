const ICONS = {
  home: <path d="M4 20V10l8-6 8 6v10h-5v-6H9v6z" />,
  me: <><circle cx="12" cy="8" r="4" /><path d="M4 21c0-5 4-7 8-7s8 2 8 7" /></>,
  kin: <><circle cx="12" cy="5" r="2.6" /><circle cx="5" cy="19" r="2.6" /><circle cx="19" cy="19" r="2.6" /><path d="M12 7.6V12M5 16.4V12h14v4.4" /></>,
  share: <path d="M12 15V4M8 8l4-4 4 4M5 13v7h14v-7" />,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" /></>,
};

export const Icon = ({ name }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className="size-6 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{ICONS[name]}</svg>
);

/** The four places of a tree: under the thumb on a phone, along the header on a computer. */
export default function Tabs({ tabs, at, inHeader }) {
  const shape = inHeader ? 'flex min-h-12 items-center gap-2 px-3 text-[1.0625rem] xl:px-4' : 'flex h-14 flex-1 flex-col items-center justify-center text-sm leading-5';
  const look = (on) => {
    if (on) return 'bg-peach font-bold text-door';
    return inHeader ? 'text-white hover:bg-door-dark' : 'text-muted';
  };
  return (
    <nav
      aria-label="أقسام الشجرة"
      className={inHeader
        ? 'hidden shrink-0 lg:flex'
        : 'fixed inset-x-0 bottom-0 z-20 border-t border-edge bg-white pb-[env(safe-area-inset-bottom)] lg:hidden'}
    >
      <div className={inHeader ? 'flex gap-1 xl:gap-2' : 'mx-auto flex h-[4.5rem] max-w-2xl items-center gap-1.5 px-2'}>
        {tabs.map(({ id, label, onClick }) => (
          <button
            key={id}
            type="button"
            aria-current={at === id ? 'page' : undefined}
            onClick={onClick}
            className={`rounded-[16px_16px_6px_6px] transition-colors ${shape} ${look(at === id)}`}
          >
            <Icon name={id} />
            {label}
          </button>
        ))}
      </div>
    </nav>
  );
}
