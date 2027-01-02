import { useId } from 'react';

// 16px text stops iPhones zooming the page when a field is tapped.
const BOX = 'w-full rounded-xl bg-white px-3.5 py-2 text-ink placeholder:text-muted';
const USUAL = 'min-h-[3.25rem] border-[1.5px] border-edge text-base';
const CODE = 'min-h-[3.625rem] border-2 border-door text-center text-[1.625rem] font-bold tracking-widest';

export default function Field({ label, hint, multiline, code, className = '', ...props }) {
  const id = useId();
  const Tag = multiline ? 'textarea' : 'input';
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 block text-sm font-bold text-door">{label}</label>
      <Tag id={id} className={`${BOX} ${code ? CODE : USUAL}`} aria-describedby={hint ? `${id}-hint` : undefined} {...props} />
      {hint && <p id={`${id}-hint`} className="mt-1 text-sm text-muted">{hint}</p>}
    </div>
  );
}

/** One box for a username or an email. The phone must not correct it or start it with a capital. */
export const LoginField = (props) => (
  <Field type="text" inputMode="email" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={255} dir="ltr" required {...props} />
);

/** One choice out of a few, as buttons. */
export function Choice({ label, value, onChange, options }) {
  const name = useId();
  return (
    <fieldset>
      <legend className="mb-1 text-sm font-bold text-door">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <label
            key={String(o.value)}
            className={`flex min-h-12 min-w-16 cursor-pointer items-center justify-center rounded-btn border-[1.5px] px-4 font-bold has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-door ${
              value === o.value ? 'border-door bg-peach text-door' : 'border-edge bg-white text-muted'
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
