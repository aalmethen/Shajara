const LOOKS = {
  primary: 'bg-door text-white border-door hover:bg-door-dark active:bg-door-dark',
  outline: 'bg-white text-door border-door hover:bg-peach',
  plain: 'bg-transparent text-door border-transparent hover:bg-peach',
  light: 'bg-white text-door border-white hover:bg-peach', // on a door background
  remove: 'bg-transparent text-danger border-transparent hover:bg-danger/10',
  danger: 'bg-danger text-white border-danger',
};

export default function Button({ look = 'primary', className = '', type = 'button', as: Tag = 'button', ...props }) {
  return (
    <Tag
      {...(Tag === 'button' ? { type } : {})}
      className={`inline-flex min-h-[3.25rem] items-center justify-center rounded-btn border-2 px-4 py-2 text-center font-bold transition-colors disabled:opacity-50 ${LOOKS[look]} ${className}`}
      {...props}
    />
  );
}
