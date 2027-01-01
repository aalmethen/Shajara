/* The mark: an old Kuwaiti double door with the small door people really use. */
const STUDS = [[16, 46], [27.5, 46], [39, 46], [61, 46], [72.5, 46], [84, 46], [61, 76], [72.5, 76], [84, 76]];

/** `small` is the simpler drawing for 20 to 47 pixels; `onLight` swaps the colours for a light background. */
export default function Door({ small, onLight, className = '' }) {
  const wood = onLight ? 'var(--color-door)' : 'var(--color-page)';
  const gap = onLight ? '#ffffff' : 'var(--color-door)';
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true" className={`shrink-0 ${className}`}>
      {small ? (
        <>
          <path d="M4 97V34C4 12 27 3 50 3S96 12 96 34V97Z" fill={wood} />
          <path d="M53 3V97" stroke={gap} strokeWidth="6" />
          <path d="M4 36H96" stroke={gap} strokeWidth="5" />
          <path d="M12 97V68C12 56 19 51 28 51S44 56 44 68V97Z" fill="var(--color-lamp)" />
        </>
      ) : (
        <>
          <path d="M5 97V33C5 12 28 4 50 4S95 12 95 33V97Z" fill={wood} />
          <path d="M50 4V97" stroke={gap} strokeWidth="3.4" />
          <path d="M5 36H95M50 66H95" stroke={gap} strokeWidth="3" />
          {STUDS.map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="3.4" fill={gap} />)}
          <path d="M14 97V70C14 60 20 57 27.5 57S41 60 41 70V97Z" fill="var(--color-lamp)" />
          <circle cx="35.5" cy="79" r="2.3" fill={gap} />
        </>
      )}
    </svg>
  );
}

/** The tall top of a page people arrive on: the door, the family's name, and the studs under it. */
export function Hero({ title, text, actions, className = '' }) {
  return (
    <header className={`on-door relative bg-door text-center text-white ${className}`}>
      {actions && <div className="absolute end-3 top-3 flex items-center gap-1">{actions}</div>}
      <div className="px-5 pt-4 pb-5">
        <Door className="mx-auto size-14" />
        <h1 className={`mt-1 font-title leading-relaxed font-bold break-words ${title?.length > 17 ? 'text-[2rem]' : 'text-[2.5rem]'}`}>{title}</h1>
        {text && <p className="text-peach">{text}</p>}
      </div>
      <div className="studs-big" />
    </header>
  );
}
