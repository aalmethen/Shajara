import { useId } from 'react';

// 16px text stops iPhones zooming the page when a field is tapped.
const BOX = 'w-full min-h-12 rounded-xl border border-line bg-white px-3 py-2 text-base text-ink placeholder:text-muted';

export default function Field({ label, hint, multiline, className = '', ...props }) {
  const id = useId();
  const Tag = multiline ? 'textarea' : 'input';
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 block text-sm font-bold text-gold">{label}</label>
      <Tag id={id} className={BOX} aria-describedby={hint ? `${id}-hint` : undefined} {...props} />
      {hint && <p id={`${id}-hint`} className="mt-1 text-sm text-muted">{hint}</p>}
    </div>
  );
}

/** One choice out of a few, as buttons. */
export function Choice({ label, value, onChange, options }) {
  const name = useId();
  return (
    <fieldset>
      <legend className="mb-1 text-sm font-bold text-gold">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <label
            key={String(o.value)}
            className={`flex min-h-12 min-w-16 cursor-pointer items-center justify-center rounded-xl border-[1.5px] px-4 font-bold has-focus-visible:outline-3 has-focus-visible:outline-gold-line ${
              value === o.value ? 'border-gold bg-sand text-gold-dark' : 'border-line bg-white text-muted'
            }`}
          >
            <input type="radio" name={name} className="sr-only" checked={value === o.value} onChange={() => onChange(o.value)} />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function Notice({ children }) {
  return children ? <p role="alert" className="rounded-xl bg-danger/10 px-4 py-3 text-danger">{children}</p> : null;
}
