import puppeteer from 'puppeteer-core';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import dns from 'node:dns/promises';
import { mkdtemp, rm, chown, writeFile } from 'node:fs/promises';
import { WRAPPER, UID_NOBODY, ipPrivada, hostProhibido } from './previewTestigosCaptura.js';
import { TAG_SEGUNDOS } from '../shared/previewTestigos.js';

// Creatividades que llegan como tag (script, iframe): se abre el tag UNA vez en
// un Chromium aislado y se le sacan fotos en varios segundos para que Raiza
// elija la mejor. Pedido de Raiza vía Jose, 2026-12-28.
//
// El tag es código de terceros. Además de correr como `nobody` y con sandbox,
// toda su red pasa por un proxy propio que resuelve el nombre y solo conecta a
// IPs públicas: así un tag no puede llegar al backend, a la base ni a los
// metadatos de Google Cloud, aunque use un dominio que apunte adentro.
//
// No se disfraza el navegador (queda "HeadlessChrome"): así las plataformas
// pueden reconocerlo como tráfico automático y no como una persona.

const PAGINA = 'https://preview-tag.mediaudience.com/';

// Solo IPv4: así no hay que contemplar las IPv6 que esconden una IPv4 interna
// (::ffff:127.0.0.1 y parecidas).
async function ipPublica(host) {
  if (hostProhibido(host) || net.isIPv6(host)) return null;
  const ips = net.isIPv4(host) ? [host] : (await dns.lookup(host, { all: true, family: 4 })).map((r) => r.address);
  return ips.length && !ips.some(ipPrivada) ? ips[0] : null;
}

export function abrirProxy() {
  const sockets = new Set();
  const seguir = (s) => {
    sockets.add(s);
    s.on('error', () => s.destroy());
    s.on('close', () => sockets.delete(s));
    return s;
  };
  const srv = http.createServer(async (req, res) => {
    try {
      const u = new URL(req.url);
      const ip = u.protocol === 'http:' ? await ipPublica(u.hostname.replace(/^\[|\]$/g, '')) : null;
      if (!ip) return res.writeHead(403).end();
      const headers = { ...req.headers };
      delete headers['proxy-connection'];
      const arriba = http.request(
        { host: ip, port: u.port || 80, method: req.method, path: u.pathname + u.search, headers },
        (r) => {
          res.writeHead(r.statusCode, r.headers);
          r.pipe(res);
        }
      );
      arriba.on('socket', seguir);
      arriba.on('error', () => (res.headersSent ? res.destroy() : res.writeHead(502).end()));
      req.pipe(arriba);
    } catch {
      if (!res.headersSent) res.writeHead(502);
      res.end();
    }
  });
  srv.on('connection', seguir);
  srv.on('connect', async (req, cliente, cabeza) => {
    seguir(cliente);
    try {
      const u = new URL(`http://${req.url}`);
      const ip = await ipPublica(u.hostname.replace(/^\[|\]$/g, ''));
      if (!ip) return cliente.end('HTTP/1.1 403 Forbidden\r\n\r\n');
      // new URL() borra el puerto 80 por ser el de http; CONNECT siempre lo trae.
      const arriba = seguir(net.connect(Number(u.port || 80), ip, () => {
        cliente.write('HTTP/1.1 200 Connection Established\r\n\r\n');
        if (cabeza.length) arriba.write(cabeza);
        arriba.pipe(cliente);
        cliente.pipe(arriba);
      }));
      arriba.on('close', () => cliente.destroy());
      cliente.on('close', () => arriba.destroy());
    } catch {
      cliente.end('HTTP/1.1 502 Bad Gateway\r\n\r\n');
    }
  });
  return new Promise((resolve, reject) => {
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () =>
      resolve({
        puerto: srv.address().port,
        cerrar: () => {
          for (const s of sockets) s.destroy();
          srv.close();
        },
      })
    );
  });
}

// Macros que normalmente reemplaza el ad server del medio. Sin esto muchos tags
// quedan rotos (URL de clic inválida, cachebuster repetido).
export function reemplazarMacros(tag) {
  const azar = String(Math.floor(Math.random() * 1e12));
  return tag
    .replace(/%%CACHEBUSTER%%|\$\{CACHEBUSTER\}|\$\{AD_CACHEBUSTER\}|\[timestamp\]|\[CACHEBUSTER\]|\[RANDOM\]|\{\{CACHEBUSTER\}\}|\{random\}/gi, azar)
    .replace(/%%(?:CLICK_URL|VIEW_URL)_(?:UNESC|ESC|ESC_ESC)%%|\$\{CLICK_URL(?:_ENC)?\}|\[CLICK_?URL\]|\{\{CLICK_URL\}\}/gi, '');
}

const documento = (tag, ancho, alto) => `<!doctype html><html lang="es"><head><meta charset="utf-8">
<style>html,body{margin:0;padding:0;background:#fff;overflow:hidden}#pt-tag{position:relative;width:${ancho}px;min-height:${alto}px}</style>
</head><body><div id="pt-tag">${tag}</div></body></html>`;

// Esquina de la pieza: algunos tags la centran o la bajan unos píxeles.
function ubicarPieza(ancho, alto) {
  for (const el of document.querySelectorAll('iframe,img,canvas,video,ins,div,a')) {
    const r = el.getBoundingClientRect();
    if (el.id !== 'pt-tag' && Math.abs(r.width - ancho) <= 2 && Math.abs(r.height - alto) <= 2 && r.left >= 0 && r.top >= 0) {
      return { x: Math.round(r.left), y: Math.round(r.top) };
    }
  }
  return { x: 0, y: 0 };
}

// Porcentaje del color más repetido: si es casi todo un solo color, está vacío.
async function colorDominante(b64) {
  const img = new Image();
  img.src = `data:image/png;base64,${b64}`;
  await img.decode();
  const c = document.createElement('canvas');
  c.width = 160;
  c.height = Math.max(1, Math.round((160 * img.height) / img.width));
  const x = c.getContext('2d');
  x.drawImage(img, 0, 0, c.width, c.height);
  const d = x.getImageData(0, 0, c.width, c.height).data;
  const n = new Map();
  for (let i = 0; i < d.length; i += 4) {
    const k = ((d[i] >> 3) << 10) | ((d[i + 1] >> 3) << 5) | (d[i + 2] >> 3);
    n.set(k, (n.get(k) || 0) + 1);
  }
  return Math.max(...n.values()) / (d.length / 4);
}

// Devuelve { cuadros: [{ n, segundo, vacio }], vacio }. Los PNG
// (al doble de tamaño) quedan en `dir` como <prefijo>-<n>.png.
export async function fotografiarTag({ tag, ancho, alto, dir, prefijo }) {
  const perfil = await mkdtemp(path.join(os.tmpdir(), 'testigo-tag-'));
  let proxy;
  let browser;
  try {
    await chown(perfil, UID_NOBODY, UID_NOBODY);
    proxy = await abrirProxy();
    browser = await puppeteer.launch({
      executablePath: WRAPPER,
      headless: true,
      userDataDir: perfil,
      protocolTimeout: 60000,
      args: [
        '--disable-dev-shm-usage', '--hide-scrollbars', '--mute-audio', '--deny-permission-prompts', '--no-first-run', '--lang=es-419',
        `--proxy-server=http://127.0.0.1:${proxy.puerto}`,
        '--proxy-bypass-list=<-loopback>',
        '--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
        '--autoplay-policy=no-user-gesture-required',
      ],
      env: { HOME: perfil, PATH: '/usr/bin:/bin' },
    });
    const revisor = await browser.newPage();
    const page = await browser.newPage();
    // Un tag no debería abrir ventanas solo; si lo hace, se cierran.
    page.on('popup', (p) => p?.close().catch(() => {}));
    page.on('dialog', (d) => d.dismiss().catch(() => {}));
    await page.setViewport({ width: ancho, height: alto, deviceScaleFactor: 2 });
    await page.setRequestInterception(true);
    let servida = false;
    page.on('request', (req) => {
      const principal = req.isNavigationRequest() && req.frame() === page.mainFrame();
      if (!principal) return req.continue().catch(() => {});
      // Solo se carga nuestra página; el tag no puede llevarse la pestaña.
      // 204 = el navegador se queda donde está (abortar mostraría un error).
      if (servida) return req.respond({ status: 204 }).catch(() => {});
      servida = true;
      return req
        .respond({ status: 200, contentType: 'text/html; charset=utf-8', body: documento(reemplazarMacros(tag), ancho, alto) })
        .catch(() => {});
    });
    await page.goto(PAGINA, { waitUntil: 'load', timeout: 20000 }).catch((err) => {
      if (!/timeout/i.test(err.message)) throw err;
    });
    await page.bringToFront();
    const inicio = Date.now();
    const cuadros = [];
    for (const [n, segundo] of TAG_SEGUNDOS.entries()) {
      await new Promise((r) => setTimeout(r, Math.max(0, inicio + segundo * 1000 - Date.now())));
      const pos = await page.evaluate(ubicarPieza, ancho, alto).catch(() => ({ x: 0, y: 0 }));
      const buf = Buffer.from(
        await page.screenshot({ type: 'png', captureBeyondViewport: true, clip: { ...pos, width: ancho, height: alto } })
      );
      const dominante = await revisor.evaluate(colorDominante, buf.toString('base64')).catch(() => 0);
      await writeFile(path.join(dir, `${prefijo}-${n}.png`), buf);
      cuadros.push({ n, segundo, vacio: dominante > 0.995 });
    }
    return { cuadros, vacio: cuadros.every((c) => c.vacio) };
  } finally {
    await browser?.close().catch(() => {});
    proxy?.cerrar();
    await rm(perfil, { recursive: true, force: true }).catch(() => {});
  }
}
