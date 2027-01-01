/* Small pieces the tree's screens share. */
export function PersonCard({ person, note, onOpen, strong, center }) {
  return (
    <button
      type="button"
      onClick={() => onOpen(person)}
      className={`min-h-15 w-full min-w-0 rounded-xl border px-3 py-2 transition-colors hover:bg-sand ${strong ? 'border-2 border-gold-line bg-sand' : 'border-line bg-white'} ${center ? 'text-center' : 'text-start'}`}
    >
      <span className="block font-bold break-words">{person.first_name}</span>
      {note && <span className="block text-sm leading-snug text-muted">{note}</span>}
    </button>
  );
}

export function AddTile({ children, onClick }) {
  return (
    <button type="button" onClick={onClick} className="min-h-15 w-full rounded-xl border-[1.5px] border-dashed border-gold-line px-3 py-2 font-bold text-gold hover:bg-sand">
      {children}
    </button>
  );
}

export const Grid = ({ children }) => <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{children}</div>;

export function Section({ title, children }) {
  return (
    <section className="mt-6">
      <h2 className="mb-2 font-bold text-gold">{title}</h2>
      {children}
    </section>
  );
}

/** The bar with the main actions, always within thumb reach. */
export function BottomBar({ children }) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-white">
      <div className="mx-auto flex max-w-2xl gap-3 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] [&>*]:flex-1">{children}</div>
    </div>
  );
}
