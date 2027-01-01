const { toLatinDigits } = require('./digits');

/**
 * Birth year in the Gregorian calendar. Years under 1500 are read as Hijri.
 * A Hijri year touches two Gregorian ones: `latest` gives the second.
 */
function birthYear(person, { latest = false } = {}) {
  const year = Number(toLatinDigits(person.birth_date).match(/\d{4}/)?.[0]);
  if (!year) return null;
  return year < 1500 ? Math.floor((latest ? year + 1 : year) * 0.970229 + 621.57) : year;
}

/**
 * What someone outside the family may see:
 *  - people who have died: name and years
 *  - living men: name only
 *  - living women, under-18s, and anyone living whose age is unknown and who has
 *    no spouse or child: no name, only "بنت أحمد" or "ولد أحمد"
 */
function redactForGuest(persons, spouses, thisYear = new Date().getFullYear()) {
  const byId = new Map(persons.map((p) => [p.id, p]));
  const hasFamily = new Set();
  for (const s of spouses) { hasFamily.add(s.person_a_id); hasFamily.add(s.person_b_id); }
  for (const p of persons) { hasFamily.add(p.father_id); hasFamily.add(p.mother_id); }

  const isHidden = (p) => {
    if (p.status === 'deceased') return false;
    if (p.gender === 'female') return true;
    const year = birthYear(p, { latest: true });
    // Only the year is known, so 18 by year may still be 17 today.
    return year ? thisYear - year <= 18 : !hasFamily.has(p.id);
  };

  const label = (p) => {
    const father = byId.get(p.father_id);
    if (father && !isHidden(father)) return `${p.gender === 'female' ? 'بنت' : 'ولد'} ${father.first_name}`;
    if (p.gender === 'female') {
      const marriage = spouses.find((s) => s.person_a_id === p.id || s.person_b_id === p.id);
      const husband = marriage && byId.get(marriage.person_a_id === p.id ? marriage.person_b_id : marriage.person_a_id);
      if (husband && !isHidden(husband)) return `زوجة ${husband.first_name}`;
      return 'من نساء العائلة';
    }
    return 'من العائلة';
  };

  return {
    // In an order that says nothing: eldest first would give away the hidden birth years.
    persons: [...persons].sort((a, b) => (a.id < b.id ? -1 : 1)).map((p) => {
      const base = { id: p.id, gender: p.gender, father_id: p.father_id, mother_id: p.mother_id, status: p.status };
      if (isHidden(p)) return { ...base, hidden: true, first_name: label(p), family_name: null };
      const named = { ...base, first_name: p.first_name, family_name: p.family_name };
      return p.status === 'deceased' ? { ...named, birth_date: p.birth_date, death_date: p.death_date } : named;
    }),
    // Dates and divorce stay with the family.
    spouses: spouses.map(({ id, person_a_id, person_b_id, marriage_order }) => ({ id, person_a_id, person_b_id, marriage_order })),
  };
}

module.exports = { redactForGuest, birthYear };
