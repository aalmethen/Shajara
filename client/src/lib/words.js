import { toArabicDigits } from './arabic.js';

const LATIN = '٠١٢٣٤٥٦٧٨٩';
export const yearOf = (date) => String(date || '').replace(/[٠-٩]/g, (d) => LATIN.indexOf(d)).match(/\d{4}/)?.[0] || '';

/** "his" or "her" ending: أبو + ه, أبو + ها */
export const their = (person) => (person.gender === 'male' ? 'ه' : 'ها');

/** Counts the way Arabic does: ولد، ولدين، ٣ أولاد، ١١ ولد */
export function count(n, one, two, few, many = one) {
  if (n === 1) return one;
  if (n === 2) return two;
  const rest = n % 100;
  return `${toArabicDigits(n)} ${rest >= 3 && rest <= 10 ? few : many}`;
}
export const peopleCount = (n) => count(n, 'شخص واحد', 'شخصين', 'أشخاص', 'شخص');
export const generationCount = (n) => count(n, 'جيل واحد', 'جيلين', 'أجيال', 'جيل');

/** What an account may do in a tree. A main admin is one nobody invited: only they add and remove admins. */
export const roleName = (role, main) => ({ admin: main ? 'المسؤول الرئيسي' : 'مسؤول', editor: 'يعدّل' }[role] || 'يشوف بس');
/** What someone signs in with. */
export const loginOf = (account) => account.username || account.email;

/** "له ولدين وبنت" */
export function kidsText(person, kids) {
  const sons = kids.filter((k) => k.gender === 'male').length;
  const daughters = kids.length - sons;
  const parts = [
    sons && count(sons, 'ولد', 'ولدين', 'أولاد', 'ولد'),
    daughters && count(daughters, 'بنت', 'بنتين', 'بنات', 'بنت'),
  ].filter(Boolean);
  return parts.length ? `ل${their(person)} ${parts.join(' و')}` : '';
}

export function lifeText(person) {
  const born = toArabicDigits(yearOf(person.birth_date));
  if (person.status !== 'deceased') return born ? `مواليد ${born}` : '';
  const died = toArabicDigits(yearOf(person.death_date));
  const years = born && died ? `${born} – ${died}` : born ? `مواليد ${born}` : died ? `توفي${person.gender === 'male' ? '' : 'ت'} ${died}` : '';
  return [`الله يرحم${their(person)}`, years].filter(Boolean).join(' · ');
}
