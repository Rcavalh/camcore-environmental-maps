'use strict';

const form = document.getElementById('unlockForm');
const field = document.getElementById('passphrase');
const status = document.getElementById('status');
const dashboard = document.getElementById('dashboard');
const workerURL = new URL('vault-worker.js?release=c12-legend-2', location.href).href;
let openKey = null;

function showLocked() {
  openKey = null;
  dashboard.removeAttribute('src');
  document.getElementById('workspace').hidden = true;
  document.getElementById('login').hidden = false;
  status.textContent = '';
  field.focus();
}

async function activeWorker() {
  if (!navigator.serviceWorker || !crypto.subtle) throw new Error('Use a browser with HTTPS and Web Crypto support.');
  await navigator.serviceWorker.register(workerURL, {scope: './', updateViaCache: 'none'});
  await navigator.serviceWorker.ready;
  if (navigator.serviceWorker.controller?.scriptURL === workerURL) return;
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      navigator.serviceWorker.removeEventListener('controllerchange', done);
      reject(new Error('Reload the collection and try again.'));
    }, 6000);
    function done() {
      if (navigator.serviceWorker.controller?.scriptURL !== workerURL) return;
      clearTimeout(timeout);
      navigator.serviceWorker.removeEventListener('controllerchange', done);
      resolve();
    }
    navigator.serviceWorker.addEventListener('controllerchange', done);
    done();
  });
}

navigator.serviceWorker?.addEventListener('message', event => {
  if (event.source.scriptURL !== workerURL || event.data?.type !== 'C12_GET_KEY') return;
  event.ports[0]?.postMessage(openKey);
});

form.addEventListener('submit', async event => {
  event.preventDefault();
  const button = form.querySelector('button');
  button.disabled = true;
  status.textContent = 'Opening the collection…';
  const passphrase = field.value;
  field.value = '';
  try {
    await activeWorker();
    const response = await fetch('vault.json', {cache: 'no-store'});
    if (!response.ok) throw new Error('The encrypted collection is temporarily unavailable.');
    const manifest = await response.json();
    const bytes = new TextEncoder();
    const material = await crypto.subtle.importKey('raw', bytes.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
    openKey = await crypto.subtle.deriveKey({
      name: 'PBKDF2', salt: Uint8Array.from(atob(manifest.salt), value => value.charCodeAt(0)),
      iterations: manifest.iterations, hash: 'SHA-256',
    }, material, {name: 'AES-GCM', length: 256}, false, ['decrypt']);
    const probe = await fetch('dashboard/index.html', {cache: 'no-store'});
    if (probe.status === 401) throw new Error('The passphrase did not unlock the collection.');
    if (!probe.ok) throw new Error('The dashboard is temporarily unavailable.');
    dashboard.src = 'dashboard/index.html';
    document.getElementById('login').hidden = true;
    document.getElementById('workspace').hidden = false;
    status.textContent = '';
  } catch (error) {
    openKey = null;
    status.textContent = error.message;
    field.focus();
  } finally {
    button.disabled = false;
  }
});

document.getElementById('lock').addEventListener('click', showLocked);
window.addEventListener('pagehide', showLocked);
