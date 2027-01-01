/** Makes different spellings of the same name equal: أحمد = احمد, فاطمة = فاطمه. */
export function normalize(text) {
  return String(text ?? '')
    .normalize('NFKC')
    .replace(/[\u064B-\u065F\u0670\u0640\u200B-\u200F]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/[ىی]/g, 'ي')
    .replace(/ک/g, 'ك')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

const LINK_WORDS = new Set(['بن', 'بنت', 'ابن', 'ابنه', 'ولد']);
const withoutAl = (word) => (word.length > 4 && word.startsWith('ال') ? word.slice(2) : word);
const compact = (text) => normalize(text).replace(/ /g, '');

export const toArabicDigits = (value) => String(value).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);

/**
 * Finds people by any part of their name: "احمد", "أحمد بن حمد", "عبد الله", "ناصر العلاني".
 * `lineOf(person)` gives first names from the person up through their fathers.
 */
export function searchPeople(people, query, lineOf, limit = 20) {
  const words = normalize(query).split(' ').filter((w) => w && !LINK_WORDS.has(w));
  if (!words.length) return [];
  const joined = words.join('');

  const scored = [];
  people.forEach((person, order) => {
    if (person.hidden) return;
    const line = lineOf(person).map(compact);
    const family = withoutAl(compact(person.family_name));
    let score = 0;

    if (line[0] === joined) score = 5;
    else if (line.join('').startsWith(joined)) score = 4;
    else if (inOrder(words, line, family)) score = 3;
    else if (family && family.startsWith(withoutAl(joined))) score = 1;

    if (score) scored.push({ person, score, order });
  });

  return scored.sort((a, b) => b.score - a.score || a.order - b.order).slice(0, limit).map((s) => s.person);
}

// The first word is the person's own name; the rest may skip a generation ("أحمد العلاني").
// Two typed words can be one name ("عبد الله").
function inOrder(words, line, family) {
  const names = family ? [...line, family] : line;
  const match = (w, n) => {
    if (w === words.length) return true;
    for (let i = n; i < (w === 0 ? 1 : names.length); i++) {
      for (let take = 1; take <= 2 && w + take <= words.length; take++) {
        const piece = words.slice(w, w + take).join('');
        const isLast = w + take === words.length;
        const name = names[i];
        const typed = i === names.length - 1 && family ? withoutAl(piece) : piece;
        if ((isLast ? name.startsWith(typed) : name === typed) && match(w + take, i + 1)) return true;
      }
    }
    return false;
  };
  return match(0, 0);
}
