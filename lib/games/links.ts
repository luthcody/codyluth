const MAX_BYTES = 15 * 1024 * 1024;
const MAX_PAGE_BYTES = 1024 * 1024;
const MAX_HOPS = 6;
const TIMEOUT_MS = 12 * 1000;

/** A problem with the link to show to whoever pasted it. */
export class LinkError extends Error {}

const NOT_A_PICTURE = "Couldn't find a picture at that link. Save the photo to your device and add it as a file instead.";

function isPublicV4(address: string) {
  const [a, b, c] = address.split('.').map(Number);
  return !(
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 100 && b >= 64 && b < 128) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b < 32) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0 && c === 0) ||
    (a === 198 && (b === 18 || b === 19))
  );
}

/** Ordinary internet addresses all start with 2 or 3. 2002 and 64:ff9b can hide a private address inside. */
const isPublicV6 = (address: string) => /^[23][0-9a-f]{3}:/i.test(address) && !/^2002:/i.test(address);

async function lookUp(host: string, type: 'A' | 'AAAA') {
  const response = await fetch(`https://dns.google/resolve?name=${encodeURIComponent(host)}&type=${type}`, {
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new LinkError("Couldn't check that link. Try again.");
  const { Answer = [] } = (await response.json()) as { Answer?: { type: number; data: string }[] };
  return Answer.filter((record) => record.type === (type === 'A' ? 1 : 28)).map((record) => record.data);
}

/** Refuses anything that isn't an ordinary website, so a link can't be used to reach private machines. */
async function requirePublic(url: URL) {
  const host = url.hostname.replace(/\.$/, '');
  const refused = new LinkError("That link can't be used. It needs to be a normal web address.");
  if (!/^https?:$/.test(url.protocol) || url.port || url.username || url.password) throw refused;
  // The URL parser has already turned odd spellings such as 0x7f.1 into 127.0.0.1.
  if (!host.includes('.') || host.startsWith('[') || /^[\d.]+$/.test(host)) throw refused;
  if (/\.(local|localhost|internal|lan|home|corp|arpa)$/i.test(host)) throw refused;
  const [v4, v6] = await Promise.all([lookUp(host, 'A'), lookUp(host, 'AAAA')]);
  if (!v4.length && !v6.length) throw new LinkError("That website can't be found. Check the link.");
  if (!v4.every(isPublicV4) || !v6.every(isPublicV6)) throw refused;
}

/** Swaps the links that photo sites give out for the picture itself, at a useful size. */
function direct(url: URL) {
  const drive = url.hostname === 'drive.google.com' && (/\/d\/([\w-]+)/.exec(url.pathname)?.[1] || url.searchParams.get('id'));
  if (drive && url.pathname !== '/thumbnail') return new URL(`https://drive.google.com/thumbnail?id=${drive}&sz=w1600`);
  if (/(^|\.)dropbox\.com$/.test(url.hostname)) {
    url.searchParams.delete('dl');
    url.searchParams.set('raw', '1');
  }
  if (/^lh\d+\.googleusercontent\.com$/.test(url.hostname)) url.pathname = url.pathname.replace(/=[^/=]*$/, '') + '=w1600';
  return url;
}

async function readUpTo(response: Response, max: number, cut = false) {
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = response.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max && !cut) {
      await reader.cancel();
      throw new LinkError('That picture is too big.');
    }
    chunks.push(value);
    if (size > max) {
      await reader.cancel();
      break;
    }
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.length;
  }
  return bytes;
}

/** Goes by the file itself, because plenty of sites label pictures wrongly. */
export function pictureType(bytes: Uint8Array) {
  const text = String.fromCharCode(...Array.from(bytes.subarray(0, 12)));
  if (text.startsWith('\xff\xd8\xff')) return 'image/jpeg';
  if (text.startsWith('\x89PNG')) return 'image/png';
  if (text.startsWith('GIF8')) return 'image/gif';
  if (text.startsWith('RIFF') && text.endsWith('WEBP')) return 'image/webp';
  if (text.slice(4, 8) === 'ftyp') return /avi[fs]/.test(text.slice(8)) ? 'image/avif' : /hei|hev|mif/.test(text.slice(8)) ? 'image/heic' : null;
  return null;
}

/** The picture a page shows when it's shared, which for a photo page is the photo. */
function sharedPicture(html: string) {
  for (const [tag] of Array.from(html.matchAll(/<meta\b[^>]*>/gi))) {
    if (!/\b(property|name)\s*=\s*["']?(og:image|twitter:image)(:secure_url|:url)?["'\s>]/i.test(tag)) continue;
    const content = /\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag);
    if (content) return (content[1] ?? content[2]).replace(/&amp;/g, '&').replace(/&#0*38;|&#x0*26;/gi, '&');
  }
  return null;
}

function parse(link: string, base?: URL) {
  try {
    return new URL(link, base);
  } catch {
    throw new LinkError("That doesn't look like a link.");
  }
}

/** Downloads the picture at a link, or the one shown on the page it leads to. */
export async function pictureFrom(link: string) {
  const typed = link.trim();
  let url = direct(parse(/^[a-z][a-z\d+.-]*:/i.test(typed) ? typed : `https://${typed}`));
  let visitedPage = false;
  for (let hop = 0; hop < MAX_HOPS; hop++) {
    await requirePublic(url);
    let response: Response;
    try {
      response = await fetch(url.href, {
        redirect: 'manual', // every address along the way is checked first
        headers: { Accept: 'image/jpeg,image/png,image/webp,image/*;q=0.8,text/html;q=0.5', 'User-Agent': 'Mozilla/5.0 (compatible)' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new LinkError("That website didn't answer. Try again, or add the photo as a file.");
    }
    const next = response.status >= 300 && response.status < 400 && response.headers.get('location');
    if (next) {
      await response.body?.cancel();
      url = direct(parse(next, url));
      continue;
    }
    if (!response.ok) {
      await response.body?.cancel();
      throw new LinkError("That link is private or doesn't work any more. Add the photo as a file instead.");
    }
    if (/html/i.test(response.headers.get('content-type') || '')) {
      const picture = !visitedPage && sharedPicture(new TextDecoder().decode(await readUpTo(response, MAX_PAGE_BYTES, true)));
      if (!picture) throw new LinkError(NOT_A_PICTURE);
      visitedPage = true;
      url = direct(parse(picture, url));
      continue;
    }
    const bytes = await readUpTo(response, MAX_BYTES);
    const type = pictureType(bytes);
    if (!type) throw new LinkError(NOT_A_PICTURE);
    return { bytes, type };
  }
  throw new LinkError(NOT_A_PICTURE);
}
