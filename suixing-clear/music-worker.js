// Keep the supplied MP3 bytes intact. The static origin ignores Range,
// so serve media byte ranges from small, independently cacheable parts.
const SONG_BYTES = 9320077;
const PART_BYTES = 512 * 1024;
const CACHE = 'suixing-song-v802';
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin || !url.pathname.endsWith('/audio/music.mp3') ||
      url.searchParams.get('stream') !== '802') return;
  event.respondWith(streamSong(event.request, url));
});

async function streamSong(request, url) {
  const range = request.headers.get('Range');
  const match = range?.match(/^bytes=(\d*)-(\d*)$/);
  let start = 0;
  let end = SONG_BYTES - 1;
  if (match) {
    if (match[1]) {
      start = Number(match[1]);
      if (match[2]) end = Math.min(end, Number(match[2]));
    } else if (match[2]) {
      start = Math.max(0, SONG_BYTES - Number(match[2]));
    }
  }
  if (start > end || start >= SONG_BYTES) {
    return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + SONG_BYTES } });
  }
  const partial = Boolean(match);
  const headers = new Headers({
    'Content-Type': 'audio/mpeg',
    'Accept-Ranges': 'bytes',
    'Content-Length': String(end - start + 1),
    'Cache-Control': 'no-store'
  });
  if (partial) headers.set('Content-Range', 'bytes '+start+'-'+end+'/'+SONG_BYTES);
  if (request.method === 'HEAD') return new Response(null, {status:partial?206:200,headers});
  let offset = start;
  const cache = await caches.open(CACHE).catch(() => null);
  const stream = new ReadableStream({
    async pull(controller) {
      if (offset > end) {
        controller.close();
        return;
      }
      try {
        const index = Math.floor(offset / PART_BYTES);
        const name = String(index).padStart(2, '0') + '.bin';
        const path = new URL('parts/' + name + '?v=802', url);
        let response = cache ? await cache.match(path.href) : undefined;
        if (!response) {
          response = await fetch(path.href);
          if (!response.ok) throw Error('Music part unavailable');
          if (cache) await cache.put(path.href, response.clone()).catch(()=>{});
        }
        const bytes = new Uint8Array(await response.arrayBuffer());
        const first = offset % PART_BYTES;
        const last = Math.min(bytes.length, first + end - offset + 1);
        if(last <= first) throw Error('Incomplete music part');
        controller.enqueue(bytes.subarray(first, last));
        offset += last-first;
        if (offset > end) controller.close();
      } catch(error) {
        controller.error(error);
      }
    }
  });
  return new Response(stream, {status:partial?206:200,headers});
}
