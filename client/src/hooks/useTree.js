import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { treesAPI, errorText } from '../api/client';
import { buildFamily } from '../lib/family';
import { keyIn, nameIn } from '../lib/share';

const nameKey = (slug) => `shajara_name:${slug}`;

/** Opens one family's tree: 'loading' | 'locked' | 'error' | 'ready'. */
export function useTree(slug) {
  const { pathname, search, hash } = useLocation();
  const navigate = useNavigate();
  // Something to call the tree while a sleeping server wakes up: what the server said last time on this phone, or the link's own words.
  const [state, setState] = useState(() => ({ status: 'loading', name: localStorage.getItem(nameKey(slug)) || nameIn(hash) }));
  const latest = useRef(0);
  const started = useRef(false);
  const key = useRef(''); // from a one-tap link, until it has been used
  const oldLink = useRef(false);
  const cleanAddress = useRef(null);
  useEffect(() => { cleanAddress.current = () => navigate({ pathname, search }, { replace: true }); });

  const load = useCallback(async ({ asGuest = false } = {}) => {
    const request = ++latest.current;
    try {
      if (key.current) {
        let refused = false;
        try {
          await treesAPI.enter(slug, { key: key.current });
        } catch (err) {
          // Anyone already inside stays inside; the rest are told the link is old.
          if (err.response?.status !== 403) throw err;
          refused = true;
        }
        if (request !== latest.current) return;
        key.current = '';
        oldLink.current = refused;
        // Only now: until the server has answered, a page that reloads still needs the key.
        // After that it goes, so it isn't copied or shown by accident.
        cleanAddress.current();
      }
      const res = await treesAPI.open(slug, { asGuest });
      if (request !== latest.current) return;
      if (res.role !== 'guest') oldLink.current = false;
      try { localStorage.setItem(nameKey(slug), res.tree.name); } catch { /* a full phone only loses the name on the next wait */ }
      setState({ status: 'ready', ...res, oldLink: oldLink.current, family: buildFamily(res.persons, res.spouses, res.tree.root_person_id) });
    } catch (err) {
      if (request !== latest.current) return;
      const body = err.response?.data;
      if (body?.locked) setState({ status: 'locked', name: body.name, oldLink: oldLink.current });
      // Keep showing a tree that is already open if a refresh fails.
      else setState((now) => (now.status === 'ready' ? now : { status: 'error', message: errorText(err) }));
    }
  }, [slug]);

  const linkKey = keyIn(hash);
  useEffect(() => {
    if (linkKey) key.current = linkKey;
    else if (started.current) return; // the address was cleaned; nothing new to open
    started.current = true;
    load();
  }, [linkKey, load]);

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
