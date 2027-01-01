import { useCallback, useEffect, useRef, useState } from 'react';
import { treesAPI, errorText } from '../api/client';
import { buildFamily } from '../lib/family';

/** Opens one family's tree: 'loading' | 'locked' | 'error' | 'ready'. */
export function useTree(slug) {
  const [state, setState] = useState({ status: 'loading' });
  const latest = useRef(0);

  const load = useCallback(async ({ asGuest = false } = {}) => {
    const request = ++latest.current;
    try {
      const res = await treesAPI.open(slug, { asGuest });
      if (request !== latest.current) return;
      setState({ status: 'ready', ...res, family: buildFamily(res.persons, res.spouses) });
    } catch (err) {
      if (request !== latest.current) return;
      const body = err.response?.data;
      if (body?.locked) setState({ status: 'locked', name: body.name });
      // Keep showing a tree that is already open if a refresh fails.
      else setState((now) => (now.status === 'ready' ? now : { status: 'error', message: errorText(err) }));
    }
  }, [slug]);

  useEffect(() => { load(); }, [load]);

  return [state, load];
}

/** Which person "me" is in this tree, remembered on this phone only. */
export function useMe(slug) {
  const key = `shajara_me:${slug}`;
  const [id, setId] = useState(() => localStorage.getItem(key));
  const save = (next) => {
    if (next) localStorage.setItem(key, next); else localStorage.removeItem(key);
    setId(next);
  };
  return [id, save];
}
