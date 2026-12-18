'use strict';

const base = new URL(self.registration.scope);
const route = new URL('dashboard/', base).pathname;
const encoder = new TextEncoder();
const mime = new Map([
  ['html', 'text/html; charset=utf-8'], ['js', 'text/javascript; charset=utf-8'],
  ['css', 'text/css; charset=utf-8'], ['json', 'application/json'],
  ['csv', 'text/csv; charset=utf-8'], ['png', 'image/png'], ['svg', 'image/svg+xml'],
]);
let manifestPromise;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

function manifest() {
  manifestPromise ??= fetch(new URL('vault.json', base), {cache: 'no-store'}).then(async res => {
    if (!res.ok) throw new Error('Missing vault manifest');
    const data = await res.json();
    return {...data, files: new Set(data.files)};
  }).catch(error => {
    manifestPromise = null;
    throw error;
  });
  return manifestPromise;
}

function ask(client) {
  return new Promise(resolve => {
    const channel = new MessageChannel();
    const end = key => {
      clearTimeout(timeout);
      channel.port1.close();
      resolve(key);
    };
    const timeout = setTimeout(() => end(null), 1500);
    channel.port1.onmessage = event => end(event.data);
    client.postMessage({type: 'C12_GET_KEY'}, [channel.port2]);
  });
}

async function keys(clientId) {
  const caller = clientId ? await self.clients.get(clientId) : null;
  const candidates = (await self.clients.matchAll({type: 'window', includeUncontrolled: true}))
    .filter(client => {
      const url = new URL(client.url);
      return url.origin === base.origin && [base.pathname, base.pathname+'index.html'].includes(url.pathname);
    });
  if (caller && candidates.some(client => client.id === caller.id)) return [await ask(caller)].filter(Boolean);
  return (await Promise.all(candidates.map(ask))).filter(Boolean);
}

async function unpack(event, url) {
  const name = decodeURIComponent(url.pathname.slice(route.length));
  if (!name || name.split('/').some(part => !part || part.startsWith('.') || part.includes('\\'))) {
    return new Response('Asset unavailable.', {status: 404});
  }
  const candidates = await keys(event.clientId);
  if (!candidates.length) return new Response('Unlock the collection first.', {status: 401});
  const data = await manifest();
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(name)));
  const id = Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('');
  if (!data.files.has(id)) return new Response('Asset unavailable.', {status: 404});
  const revision = data.revisions?.[id];
  const asset = id + (revision ? '-' + revision : '');
  const response = await fetch(new URL('payload/' + data.version + '/' + asset + '.bin', base));
  if (!response.ok) return new Response('Encrypted asset unavailable.', {status: 502});
  const bytes = new Uint8Array(await response.arrayBuffer());
  for (const key of candidates) {
    try {
      const body = await crypto.subtle.decrypt({
        name: 'AES-GCM', iv: bytes.subarray(0, 12),
        additionalData: encoder.encode(data.version + ':' + name),
      }, key, bytes.subarray(12));
      return new Response(event.request.method === 'HEAD' ? null : body, {headers: {
        'Content-Type': mime.get(name.split('.').at(-1)) || 'application/octet-stream',
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      }});
    } catch (error) {
      if (error.name !== 'OperationError') throw error;
    }
  }
  return new Response('The passphrase did not unlock the collection.', {status: 401});
}

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (url.origin !== base.origin || !url.pathname.startsWith(route)) return;
  event.respondWith(unpack(event, url).catch(() => new Response('Dashboard asset unavailable.', {status: 502})));
});
