import puppeteer from 'puppeteer-core';
import path from 'node:path';
import dns from 'node:dns/promises';
import net from 'node:net';
import { fileURLToPath } from 'node:url';
import { mkdtemp, rm, chown, writeFile } from 'node:fs/promises';
import os from 'node:os';
import { FORMATOS_TESTIGO, VIEWPORT_TESTIGO } from '../shared/previewTestigos.js';

// Captura del medio para Admin > Preview Testigos: abre la URL como desktop y
// como celular, oculta popups (cookies, notificaciones push, modales) y
// devuelve la página completa en JPG + los espacios de publicidad que calzan
// con los formatos IAB.
//
// Chromium NO corre como root: el wrapper chromium-captura.sh baja a
// `nobody` antes de ejecutarlo (así puede usar su propio sandbox). Las
// páginas de medios cargan anuncios de terceros; no queremos ese código con
// permisos de root en el server del hub.

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const WRAPPER = path.join(__dirname, 'captura', 'chromium-captura.sh');
const ALTO_MAXIMO = 6000; // px CSS; más que eso es una página infinita
export const UID_NOBODY = 65534;

const UA_MOBILE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

// --- Bloqueo de direcciones internas (SSRF) ---------------------------------

export function ipPrivada(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return (
      a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224
    );
  }
  const v = ip.toLowerCase();
  if (v.startsWith('::ffff:')) return ipPrivada(v.slice(7));
  return v === '::' || v === '::1' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80');
}

export function hostProhibido(host) {
  const h = host.replace(/^\[|\]$/g, '').toLowerCase();
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.internal') || h.endsWith('.local')) return true;
  return net.isIP(h) ? ipPrivada(h) : false;
}

// Valida la URL antes de abrirla: http(s), sin usuario/clave y con un host
// público (también resuelto por DNS).
export async function validarUrlMedio(texto) {
  let u;
  try {
    u = new URL(String(texto || '').trim());
  } catch {
    throw new Error('La URL no es válida. Tiene que empezar con https://');
  }
  if (!['http:', 'https:'].includes(u.protocol)) throw new Error('La URL tiene que empezar con https://');
  if (u.username || u.password) throw new Error('La URL no puede llevar usuario ni clave');
  if (hostProhibido(u.hostname)) throw new Error('Esa dirección no es un medio público');
  let ips;
  try {
    ips = await dns.lookup(u.hostname, { all: true });
  } catch {
    throw new Error(`No se encontró el sitio ${u.hostname}. Revisa la URL.`);
  }
  if (!ips.length || ips.some((r) => ipPrivada(r.address))) throw new Error('Esa dirección no es un medio público');
  return u.toString();
}

// Avisos de proveedores conocidos (OneSignal, Didomi, Quantcast, OneTrust,
// Cookiebot, Funding Choices, Piano) que se ocultan aunque no estén "fijos".
const CSS_POPUPS = `
  #onesignal-slidedown-container, #onesignal-popover-container, #onesignal-bell-container, .onesignal-slidedown-container,
  #didomi-host, #qc-cmp2-container, #onetrust-consent-sdk, #CybotCookiebotDialog, .fc-consent-root, .fc-dialog-overlay,
  .tp-modal, .tp-backdrop, [id^="sp_message_container"],
  ins.adsbygoogle[data-anchor-status], ins[id^="gpt_unit_"], ins.adsbygoogle[data-vignette-loaded], [id^="google_vignette"] { display: none !important; }`;

// --- Dentro de la página -----------------------------------------------------

// Bloquea todo lo flotante del sitio (pedido de Raiza 2026-11-24: zócalos,
// stickies, anclas de Google, avisos): cualquier elemento `fixed` se oculta,
// salvo la cabecera pegada arriba (se deja en su lugar como parte de la
// página); los `sticky` pasan a `relative` y quedan en su lugar del flujo.
// Se instala como intervalo porque muchos zócalos aparecen tarde.
function bloquearFlotantes() {
  const RX =
    /(onesignal|cookie|consent|gdpr|didomi|qc-cmp|truste|osano|sp_message|fc-consent|cmp-|modal|popup|pop-up|newsletter|notific|push|interstitial|subscri|suscri|paywall|lightbox|backdrop|overlay|prompt|anchor|sticky|zocalo|footer-ad|adhesion|vignette)/i;
  // Todos los elementos, incluidos los que cuelgan directo de <html> (así
  // inserta Google sus anclas: <ins id="gpt_unit_..."> fuera del body) y los
  // de shadow DOM.
  const todos = () => {
    const out = [];
    const recorrer = (raiz) => {
      for (const el of raiz.querySelectorAll('*')) {
        out.push(el);
        if (el.shadowRoot) recorrer(el.shadowRoot);
      }
    };
    recorrer(document);
    return out.filter((el) => !['HTML', 'HEAD', 'BODY', 'SCRIPT', 'STYLE', 'LINK', 'META'].includes(el.tagName));
  };
  const pasada = () => {
    const ancho = innerWidth;
    for (const el of todos()) {
      if (el.dataset.mauFijo) continue;
      const cs = getComputedStyle(el);
      if (cs.position === 'sticky' || cs.position === '-webkit-sticky') {
        el.style.setProperty('position', 'relative', 'important');
        el.style.setProperty('top', 'auto', 'important');
        el.style.setProperty('bottom', 'auto', 'important');
        continue;
      }
      if (cs.position !== 'fixed') continue;
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const r = el.getBoundingClientRect();
      const firma = `${el.id} ${String(el.className)} ${el.getAttribute('role') || ''}`;
      const cabecera =
        !RX.test(firma) && scrollY < 5 && r.top <= 2 && r.width >= ancho * 0.6 && r.height > 0 && r.height <= 200 &&
        el.tagName !== 'IFRAME' && !el.querySelector('iframe[id^="google_ads"], ins.adsbygoogle');
      if (cabecera) {
        // Queda arriba como parte de la página, sin flotar al desplazar.
        el.dataset.mauFijo = '1';
        el.style.setProperty('position', 'absolute', 'important');
        continue;
      }
      el.style.setProperty('display', 'none', 'important');
    }
    for (const el of [document.documentElement, document.body]) {
      el.style.setProperty('overflow', 'visible', 'important');
    }
  };
  pasada();
  clearInterval(window.__mauFlotantes);
  window.__mauFlotantes = setInterval(pasada, 300);
}

function detectarEspacios(formatos) {
  const fijo = (el) => {
    for (let n = el; n && n !== document.body; n = n.parentElement) {
      const p = getComputedStyle(n).position;
      if (p === 'fixed' || p === 'sticky') return true;
    }
    return false;
  };
  const vistos = new Set();
  const out = [];
  const ancho = innerWidth;
  for (const el of document.querySelectorAll('iframe,div,ins,img,a,aside,section,span')) {
    const r = el.getBoundingClientRect();
    if (r.width < 100 || r.height < 40) continue;
    const f = formatos.find((x) => Math.abs(r.width - x.ancho) <= 2 && Math.abs(r.height - x.alto) <= 2);
    if (!f) continue;
    const x = Math.round(r.left + scrollX);
    const y = Math.round(r.top + scrollY);
    if (x < 0 || x + f.ancho > ancho + 2 || y < 0) continue;
    const clave = `${f.ancho}x${f.alto}@${Math.round(x / 4)},${Math.round(y / 4)}`;
    if (vistos.has(clave) || fijo(el)) continue;
    vistos.add(clave);
    out.push({ w: f.ancho, h: f.alto, x, y });
  }
  return out;
}

// Otros anuncios del sitio, de cualquier tamaño: sirven para no proponer un
// lugar pegado a uno de ellos.
function detectarAnuncios() {
  const out = [];
  const sel = 'iframe[id^="google_ads_iframe"],ins.adsbygoogle,[id^="div-gpt-ad"],[data-google-query-id],iframe[src*="doubleclick"],iframe[src*="googlesyndication"]';
  for (const el of document.querySelectorAll(sel)) {
    const r = el.getBoundingClientRect();
    if (r.width < 100 || r.height < 40 || out.length >= 80) continue;
    out.push({ x: Math.round(r.left + scrollX), y: Math.round(r.top + scrollY), w: Math.round(r.width), h: Math.round(r.height) });
  }
  return out;
}

async function capturarDispositivo(browser, url, dev, destino) {
  const vp = VIEWPORT_TESTIGO[dev];
  const page = await browser.newPage();
  try {
    await page.setRequestInterception(true);
    page.on('request', (req) => {
      try {
        const u = new URL(req.url());
        if (['http:', 'https:'].includes(u.protocol) && hostProhibido(u.hostname)) return req.abort('blockedbyclient');
      } catch {
        // data:, blob:, etc.
      }
      req.continue();
    });
    if (dev === 'mobile') await page.setUserAgent(UA_MOBILE);
    await page.setViewport({
      width: vp.ancho,
      height: vp.alto,
      deviceScaleFactor: vp.escala,
      isMobile: dev === 'mobile',
      hasTouch: dev === 'mobile',
    });
    await page.goto(url, { waitUntil: 'networkidle2', timeout: 35000 }).catch((err) => {
      // Muchos medios nunca quedan "quietos" (video, sockets): si ya cargó
      // el documento, se sigue igual.
      if (!/timeout/i.test(err.message)) throw err;
    });
    // Recorre la página para que carguen las imágenes y los anuncios lazy.
    await page.evaluate(async (max) => {
      const alto = Math.min(document.documentElement.scrollHeight, max);
      for (let y = 0; y < alto; y += 500) {
        scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 220));
      }
      scrollTo(0, 0);
    }, ALTO_MAXIMO);
    await new Promise((r) => setTimeout(r, 2500));
    await page.addStyleTag({ content: CSS_POPUPS }).catch(() => {});
    await page.evaluate(() => scrollTo(0, 0));
    await page.evaluate(bloquearFlotantes);
    await new Promise((r) => setTimeout(r, 600));
    const alto = await page.evaluate(
      (max) => Math.min(Math.max(document.documentElement.scrollHeight, document.body.scrollHeight, innerHeight), max),
      ALTO_MAXIMO
    );
    // Los zócalos y avisos que aparecen tarde los agarra el intervalo.
    await new Promise((r) => setTimeout(r, 900));
    const titulo = await page.title().catch(() => '');
    // Los espacios se miden pegados a la foto: si se miden antes, un anuncio
    // que carga tarde mueve la página y el banner queda corrido.
    const antes = await page.evaluate(detectarEspacios, FORMATOS_TESTIGO);
    const anuncios = await page.evaluate(detectarAnuncios);
    const buf = await page.screenshot({
      type: 'jpeg',
      quality: 85,
      captureBeyondViewport: true,
      clip: { x: 0, y: 0, width: vp.ancho, height: alto },
    });
    await writeFile(destino, buf);
    const despues = await page.evaluate(detectarEspacios, FORMATOS_TESTIGO).catch(() => []);
    const quietos = antes.filter((a) => despues.some((d) => d.w === a.w && d.h === a.h && Math.abs(d.x - a.x) <= 4 && Math.abs(d.y - a.y) <= 4));
    const espacios = quietos.length ? quietos : antes;
    return {
      meta: {
        ancho: vp.ancho,
        alto,
        escala: vp.escala,
        anuncios,
        espacios: espacios.filter((e) => e.y + e.h <= alto).map((e, i) => ({ id: `${dev[0]}${i + 1}`, ...e, origen: 'detectado' })),
      },
      titulo,
    };
  } finally {
    await page.close().catch(() => {});
  }
}

export async function capturarMedio(url, dir) {
  const perfil = await mkdtemp(path.join(os.tmpdir(), 'testigo-chrome-'));
  await chown(perfil, UID_NOBODY, UID_NOBODY);
  const browser = await puppeteer.launch({
    executablePath: WRAPPER,
    headless: true,
    userDataDir: perfil,
    protocolTimeout: 90000,
    args: ['--disable-dev-shm-usage', '--hide-scrollbars', '--mute-audio', '--deny-permission-prompts', '--no-first-run', '--lang=es-419'],
    env: { HOME: perfil, PATH: '/usr/bin:/bin' },
  });
  try {
    const d = await capturarDispositivo(browser, url, 'desktop', path.join(dir, 'desktop.jpg'));
    const m = await capturarDispositivo(browser, url, 'mobile', path.join(dir, 'mobile.jpg'));
    return { desktop: d.meta, mobile: m.meta, titulo: (d.titulo || m.titulo || '').slice(0, 200) };
  } finally {
    await browser.close().catch(() => {});
    await rm(perfil, { recursive: true, force: true }).catch(() => {});
  }
}
