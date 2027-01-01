export const treeLink = (slug) => `${window.location.origin}/tree/${slug}`;

/**
 * Opens a closed tree with nothing to type. Browsers never send what follows the # to a server,
 * so the key stays out of server logs, link previews and search engines.
 */
export const familyLink = (slug, key) => `${treeLink(slug)}#k=${key}`;
export const keyIn = (text) => String(text || '').match(/#k=([\w-]+)/)?.[1] || '';

export const whatsAppUrl = (text) => `https://wa.me/?text=${encodeURIComponent(text)}`;

export const groupCode = (code) => String(code || '').replace(/(\d{4})(?=\d)/g, '$1 ');

/** Accepts a whole link, with or without https, or just its last part. */
export function readTreeLink(text) {
  const value = String(text || '').trim();
  const fromLink = value.match(/\/tree\/([^/?#\s]+)/);
  if (fromLink) { try { return decodeURIComponent(fromLink[1]); } catch { return fromLink[1]; } }
  return /^[^\s/:.]+$/.test(value) ? value : '';
}

export function saveFile(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000); // an iPhone asks first, and the answer can take a while
}
