import { useState } from 'react';
import { treesAPI, errorText } from '../../api/client';
import { parseCSV, parseJSON, generateTemplate } from '../../lib/importParser';
import { saveFile } from '../../lib/share';
import { peopleCount } from '../../lib/words';
import Button from '../ui/Button';
import { Notice } from '../ui/Field';
import Sheet from '../ui/Sheet';

const Problems = ({ title, list }) => (
  <div className="rounded-xl border border-door bg-peach p-4">
    <p className="font-bold">{title}</p>
    <ul className="mt-1 list-disc ps-5 text-sm">
      {list.slice(0, 20).map((text, i) => <li key={i}>{text}</li>)}
      {list.length > 20 && <li>وغيرها ({list.length - 20})</li>}
    </ul>
  </div>
);

/** Bring in many people from a spreadsheet, or a backup of a tree. */
export default function ImportSheet({ tree, onDone, onClose }) {
  const [file, setFile] = useState(null);
  const [warnings, setWarnings] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const read = async (e) => {
    const chosen = e.target.files?.[0];
    if (!chosen) return;
    setError('');
    const text = await chosen.text();
    const parsed = chosen.name.toLowerCase().endsWith('.json') ? parseJSON(text) : parseCSV(text);
    setFile({ spouses: [], ...parsed });
  };

  const send = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await treesAPI.import(tree.id, { persons: file.persons, spouses: file.spouses, root_person_id: file.root_person_id });
      await onDone({ changeId: res.changeId, text: `انضاف ${peopleCount(res.persons)}` });
      if (res.warnings.length) setWarnings(res.warnings); else onClose();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet title="إضافة من ملف" onClose={onClose}>
      <div className="space-y-4">
        <Notice>{error}</Notice>
        {warnings ? (
          <>
            <Problems title="انضافوا، بس راجع هذي:" list={warnings} />
            <Button onClick={onClose} className="w-full">تمام</Button>
          </>
        ) : (
          <>
            <p>ملف CSV من إكسل، سطر لكل شخص، واسم الأب والأم في عمود. أو نسخة احتياطية (JSON) نزّلتها من هني.</p>
            <Button look="plain" className="-ms-4" onClick={() => saveFile(new Blob([generateTemplate()], { type: 'text/csv;charset=utf-8' }), 'shajara-template.csv')}>نزّل ملف جاهز تعبّيه</Button>
            <input type="file" accept=".csv,.json" aria-label="اختر الملف" onChange={read} className="block w-full rounded-xl border-[1.5px] border-edge bg-white p-3" />
            {file?.errors.length > 0 && <Problems title="سطور ما نقدر نضيفها:" list={file.errors} />}
            {file && <Button disabled={busy || !file.persons.length} onClick={send} className="w-full">{busy ? 'نضيفهم…' : `أضف ${peopleCount(file.persons.length)}`}</Button>}
          </>
        )}
      </div>
    </Sheet>
  );
}
