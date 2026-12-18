/** Serve the public portal and the password-protected C12 dashboard on one origin. */
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

const web = await realpath(fileURLToPath(new URL('../../web/', import.meta.url)));
const preview = process.argv.includes('--preview');
const source = process.env.CAMCORE_RESULTS_DIR;
const stored = process.env.CAMCORE_RESULTS_PASSWORD_HASH ?? '';
if (!source || !/^[a-f0-9]{32}:[a-f0-9]{64}$/i.test(stored)) {
  throw new Error('Set CAMCORE_RESULTS_DIR and a salted CAMCORE_RESULTS_PASSWORD_HASH.');
}
const root = await realpath(source);
const repo = resolve(web, '..');
const within = (base, file) => {
  const path = relative(base, file);
  return path !== '..' && !path.startsWith('..' + sep) && !isAbsolute(path);
};
if (within(repo, root) || within(root, repo) || !(await stat(resolve(root, 'index.html'))).isFile()) {
  throw new Error('Use a dedicated private dashboard directory outside the repository.');
}
const [salt, expected] = stored.split(':').map(x => Buffer.from(x, 'hex'));
const sessionAge = 8 * 60 * 60;
const csrfAge = 15 * 60;
const attempts = [];
const sessions = new Map();
const csrfCookie = 'camcore_results_csrf';
const sessionCookie = 'camcore_results_session';
const resultsTitle = 'Eucalyptus Global Trial Network';
const resultsHeading = (suffix = '') =>
  '<img src="/assets/images/eucalyptus-tree.svg" alt="" width="40" height="40">' +
  '<span><i>Eucalyptus</i> Global Trial Network' + suffix + '</span>';
const mime = {
  html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8', json: 'application/json', csv: 'text/csv; charset=utf-8',
  svg: 'image/svg+xml', png: 'image/png', webp: 'image/webp', jpg: 'image/jpeg',
  txt: 'text/plain; charset=utf-8', ico: 'image/x-icon',
};
const random = () => randomBytes(32).toString('hex');
const cookie = (name, value, maxAge) =>
  name + '=' + value + '; Path=/results/; Max-Age=' + maxAge + '; HttpOnly; SameSite=Strict' + (preview ? '' : '; Secure');

function readCookie(req, name) {
  return (req.headers.cookie ?? '').split(';').map(x => x.trim())
    .find(x => x.startsWith(name + '='))?.slice(name.length + 1);
}

function protectedHeaders(res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Vary', 'Cookie');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
}

function reply(res, status, content) {
  res.writeHead(status, {'Content-Type': 'text/plain; charset=utf-8'});
  res.end(content);
}

function redirect(res, path) {
  res.writeHead(303, {'Location': path});
  res.end();
}

function render(title, body, wide = false) {
  return '<!doctype html><html lang="pt-BR" data-theme="dark"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1"><title>' + title +
    ' · Camcore Maps</title><link rel="icon" href="/assets/images/eucalyptus-tree.svg" type="image/svg+xml">' +
    '<link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/results.css"></head>' +
    '<body' + (wide ? ' class="results-workspace"' : '') + '>' +
    (wide ? '' : '<header class="site-header">' +
      '<a class="brand" href="/#collections"><img class="brand-logo" src="/assets/images/CAMCORE_LOGO_TRANSPARENT.png" alt="Camcore">' +
      '<span class="brand-label">Environmental Maps</span></a><nav><a href="/#collections">Coleções</a></nav></header>') +
    body + '</body></html>';
}

function login(res, status = 200, notice = '') {
  const csrf = random();
  res.setHeader('Set-Cookie', cookie(csrfCookie, csrf, csrfAge));
  res.writeHead(status, {'Content-Type': 'text/html; charset=utf-8'});
  res.end(render(resultsTitle, '<main class="results-entry"><section class="results-card">' +
    '<h1 class="results-heading">' + resultsHeading() + '</h1><p>Entre para abrir o heatmap C12 e o mapa dos ensaios.</p>' +
    (notice ? '<p class="results-error" role="alert">' + notice + '</p>' : '') +
    '<form class="results-form" action="/results/login" method="post"><input type="hidden" name="csrf" value="' + csrf +
    '"><label for="password">Senha de acesso</label><input id="password" name="password" type="password" maxlength="512" autocomplete="current-password" required>' +
    '<button class="results-action" type="submit">Entrar</button></form></section></main>'));
}

function dashboard(res, csrf) {
  res.writeHead(200, {'Content-Type': 'text/html; charset=utf-8'});
  res.end(render(resultsTitle, '<header class="results-toolbar"><strong class="results-heading">' + resultsHeading(' · C12') + '</strong>' +
    '<details class="results-menu"><summary>Menu</summary><nav aria-label="Navegação do dashboard">' +
    '<a href="/#collections">Coleções</a><form method="post" action="/results/logout">' +
    '<input type="hidden" name="csrf" value="' + csrf + '"><button type="submit">Sair</button></form>' +
    '</nav></details></header>' +
    '<iframe class="results-frame" src="/results/files/index.html" title="Heatmap e mapa dos ensaios C12"></iframe>', true));
}

async function parseForm(req) {
  if (!req.headers['content-type']?.startsWith('application/x-www-form-urlencoded')) return null;
  let total = 0;
  const chunks = [];
  for await (const chunk of req) {
    total += chunk.length;
    if (total > 4096) return null;
    chunks.push(chunk);
  }
  return new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
}

async function file(req, res, base, name) {
  if (!name || name.includes('\\') || name.split('/').some(part => part.startsWith('.'))) {
    return reply(res, 404, 'Arquivo não encontrado.');
  }
  try {
    const target = await realpath(resolve(base, name));
    if (!within(base, target)) return reply(res, 404, 'Arquivo não encontrado.');
    const info = await stat(target);
    if (!info.isFile()) return reply(res, 404, 'Arquivo não encontrado.');
    const type = mime[target.split('.').at(-1)] || 'application/octet-stream';
    res.writeHead(200, {'Content-Type': type, 'Content-Length': info.size});
    if (req.method === 'HEAD') return res.end();
    const stream = createReadStream(target);
    stream.on('error', () => res.destroy());
    stream.pipe(res);
  } catch (error) {
    if (res.headersSent) return res.destroy();
    if (!['ENOENT', 'ENOTDIR', 'EACCES'].includes(error.code)) throw error;
    reply(res, 404, 'Arquivo não encontrado.');
  }
}

const server = createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if (path === '/results.html' || path === '/results') return redirect(res, '/results/');
    if (!path.startsWith('/results/')) {
      if (!['GET', 'HEAD'].includes(req.method)) return reply(res, 405, 'Método não permitido.');
      return await file(req, res, web, path === '/' ? 'index.html' : path.slice(1));
    }
    protectedHeaders(res);
    const now = Date.now();
    for (const [key, value] of sessions) if (value.expires <= now) sessions.delete(key);
    const token = readCookie(req, sessionCookie);
    const session = sessions.get(token);
    if (path === '/results/' && req.method === 'GET') return session ? dashboard(res, session.csrf) : login(res);
    if (path === '/results/login' && req.method === 'POST') {
      const data = await parseForm(req);
      const password = data?.get('password');
      const csrf = data?.get('csrf');
      if (!csrf || !/^[a-f0-9]{64}$/.test(csrf) || csrf !== readCookie(req, csrfCookie) || !password || password.length > 512) {
        return login(res, 400, 'Abra o formulário novamente e digite a senha.');
      }
      while (attempts.length && attempts[0] <= now - csrfAge * 1000) attempts.shift();
      if (attempts.length >= 12) {
        res.setHeader('Retry-After', String(Math.ceil((attempts[0] + csrfAge * 1000 - now) / 1000)));
        return login(res, 429, 'Muitas tentativas. Aguarde antes de tentar novamente.');
      }
      if (!timingSafeEqual(scryptSync(password, salt, expected.length), expected)) {
        attempts.push(now);
        return login(res, 401, 'Senha incorreta.');
      }
      if (sessions.size >= 2000) return reply(res, 503, 'Tente novamente mais tarde.');
      sessions.delete(token);
      const key = random();
      sessions.set(key, {csrf: random(), expires: now + sessionAge * 1000});
      res.setHeader('Set-Cookie', [cookie(sessionCookie, key, sessionAge), cookie(csrfCookie, '', 0)]);
      return redirect(res, '/results/');
    }
    if (path === '/results/logout' && req.method === 'POST') {
      const data = await parseForm(req);
      if (!session || !data || data.get('csrf') !== session.csrf) return reply(res, 403, 'Acesso negado.');
      sessions.delete(token);
      res.setHeader('Set-Cookie', cookie(sessionCookie, '', 0));
      return redirect(res, '/results/');
    }
    if (path.startsWith('/results/files/') && ['GET', 'HEAD'].includes(req.method)) {
      if (!session) return reply(res, 401, 'Acesso restrito.');
      return await file(req, res, root, path.slice('/results/files/'.length));
    }
    return reply(res, 404, 'Página não encontrada.');
  } catch (error) {
    if (res.headersSent) return res.destroy();
    if (error instanceof URIError) return reply(res, 400, 'Endereço inválido.');
    console.error(error.code || error.name);
    reply(res, 500, 'Falha ao abrir a coleção.');
  }
});

const port = Number(process.env.PORT ?? 8765);
server.listen(port, '127.0.0.1', () => console.log('Camcore protected results listening on 127.0.0.1:' + server.address().port));
