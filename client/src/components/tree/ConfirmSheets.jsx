import { useState } from 'react';
import { personsAPI, spousesAPI, errorText } from '../../api/client';
import { peopleCount } from '../../lib/words';
import Button from '../ui/Button';
import { Choice, Notice } from '../ui/Field';
import Sheet from '../ui/Sheet';

function useRun(onDone, onClose) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (work, text) => {
    setBusy(true);
    setError('');
    try {
      await onDone({ ...(await work()), text });
      onClose();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };
  return [run, busy, error];
}

export function DeletePerson({ tree, family, person, onDone, onClose }) {
  const [run, busy, error] = useRun(onDone, onClose);
  const below = family.descendantCount(person);
  return (
    <Sheet title={`حذف ${family.shortName(person)}؟`} onClose={onClose}>
      <div className="space-y-4">
        <Notice>{error}</Notice>
        {below > 0 && (
          <p>{person.gender === 'male' ? 'عياله ومن تحتهم' : 'عيالها ومن تحتهم'} ({peopleCount(below)}) ما ينحذفون، بس ما يعود لهم {person.gender === 'male' ? 'أب مسجّل' : 'أم مسجّلة'}.</p>
        )}
        <p>إذا غلطت، اضغط «تراجع» بعد الحذف على طول.</p>
        <Button look="danger" disabled={busy} className="w-full" onClick={() => run(() => personsAPI.remove(tree.id, person.id), `انحذف ${person.first_name}`)}>حذف</Button>
      </div>
    </Sheet>
  );
}

export function EditMarriage({ tree, family, marriage, onDone, onClose }) {
  const [run, busy, error] = useRun(onDone, onClose);
  const [status, setStatus] = useState(marriage.status || 'married');
  const husband = family.get(marriage.person_a_id), wife = family.get(marriage.person_b_id);
  return (
    <Sheet title={`زواج ${husband.first_name} و${wife.first_name}`} onClose={onClose}>
      <div className="space-y-4">
        <Notice>{error}</Notice>
        <Choice label="الحالة" value={status} onChange={setStatus} options={[{ value: 'married', label: 'متزوجين' }, { value: 'divorced', label: 'مطلقين' }, { value: 'widowed', label: 'أرمل' }]} />
        <Button disabled={busy || status === marriage.status} className="w-full" onClick={() => run(() => spousesAPI.edit(tree.id, marriage.id, { status }), 'انحفظ التعديل')}>حفظ</Button>
        <Button look="plain" disabled={busy} className="w-full text-danger" onClick={() => run(() => spousesAPI.remove(tree.id, marriage.id), 'انشال الزواج')}>مسجّل بالغلط؟ شيل الزواج</Button>
      </div>
    </Sheet>
  );
}
