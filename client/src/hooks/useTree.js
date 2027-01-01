import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { treesAPI, errorText } from '../api/client';
import { buildFamily } from '../lib/family';
import { keyIn } from '../lib/share';

/** Takes the key of a one-tap link, then cleans it off the address, so it isn't copied or shown by accident. */
function useLinkKey() {
  const { pathname, search, hash } = useLocation();
  const navigate = useNavigate();
  const [key, setKey] = useState(() => keyIn(hash));
  const found = keyIn(hash);
  if (found && found !== key) setKey(found); // another link opened in the same tab
  useEffect(() => { if (found) navigate({ pathname, search }, { replace: true }); }, [found, navigate, pathname, search]);
  return key;
}

/** Opens one family's tree: 'loading' | 'locked' | 'error' | 'ready'. */
export function useTree(slug) {
  const key = useLinkKey();
  const [state, setState] = useState({ status: 'loading' });
  const latest = useRef(0);
  const usedKey = useRef('');

  const load = useCallback(async ({ asGuest = false } = {}) => {
    const request = ++latest.current;
    let oldLink = false;
    try {
      if (key && usedKey.current !== key) {
        try {
          await treesAPI.enter(slug, { key });
        } catch (err) {
          // Anyone already inside stays inside; the rest are told the link is old.
          if (err.response?.status !== 403) throw err;
          oldLink = true;
        }
        if (request !== latest.current) return;
        usedKey.current = key;
      }
      const res = await treesAPI.open(slug, { asGuest });
      if (request !== latest.current) return;
      setState({ status: 'ready', ...res, family: buildFamily(res.persons, res.spouses, res.tree.root_person_id) });
    } catch (err) {
      if (request !== latest.current) return;
      const body = err.response?.data;
      if (body?.locked) setState({ status: 'locked', name: body.name, oldLink });
      // Keep showing a tree that is already open if a refresh fails.
      else setState((now) => (now.status === 'ready' ? now : { status: 'error', message: errorText(err) }));
    }
  }, [slug, key]);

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
