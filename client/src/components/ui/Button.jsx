const LOOKS = {
  primary: 'bg-gold text-white border-gold hover:bg-gold-dark',
  outline: 'bg-white text-gold border-gold hover:bg-sand',
  plain: 'bg-transparent text-gold border-transparent hover:bg-sand',
  danger: 'bg-danger text-white border-danger',
};

export default function Button({ look = 'primary', className = '', type = 'button', as: Tag = 'button', ...props }) {
  return (
    <Tag
      {...(Tag === 'button' ? { type } : {})}
      className={`inline-flex min-h-12 items-center justify-center rounded-xl border-[1.5px] px-4 py-2 text-center font-bold transition-colors disabled:opacity-50 ${LOOKS[look]} ${className}`}
      {...props}
    />
  );
}
