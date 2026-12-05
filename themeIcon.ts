// KIX themed app icon: the same squircle + glowing K mark, recoloured for every theme.
// Updates the browser tab icon, the iOS "add to home screen" icon and the in-app logo whenever the theme changes.
export type IconPalette = { bg: string; a: string; b: string };

export const ICON_PALETTES: Record<string, IconPalette> = {
  kan: { bg: '#111226', a: '#7c5cff', b: '#22e6ff' },
  whatsapp: { bg: '#0b141a', a: '#00a884', b: '#25d366' },
  telegram: { bg: '#0e1621', a: '#2b7cd3', b: '#5eb5f7' },
  neon: { bg: '#0a0a14', a: '#ff2d95', b: '#00e5ff' },
  gold: { bg: '#14110a', a: '#d4a017', b: '#f6d365' },
  light: { bg: '#f3f3f7', a: '#6366f1', b: '#22d3ee' },
  dark: { bg: '#101015', a: '#5b5ef4', b: '#8b5cf6' },
  ocean: { bg: '#0d1a24', a: '#4aa8d8', b: '#2dd4bf' },
  forest: { bg: '#0f1a15', a: '#4fae86', b: '#a3e635' },
  sunset: { bg: '#1b1416', a: '#d4805a', b: '#f472b6' },
  rose: { bg: '#1a1319', a: '#cf6fa0', b: '#c084fc' },
  graphite: { bg: '#141416', a: '#8b8fa0', b: '#d1d5db' },
  midnight: { bg: '#0a0f1e', a: '#6b74e0', b: '#22d3ee' },
  aurora: { bg: '#0b1a1c', a: '#2bb7a7', b: '#7ddc9a' },
  ember: { bg: '#1a1410', a: '#e0903f', b: '#e8c06a' },
  lavender: { bg: '#15131f', a: '#a58bf0', b: '#e0a3f0' },
  mocha: { bg: '#17120f', a: '#c08a62', b: '#e5c9a0' },
  coral: { bg: '#1a1216', a: '#ff7a6b', b: '#ffb36b' },
  galaxy: { bg: '#070b1f', a: '#7b5cff', b: '#37f0c6' },
  royal: { bg: '#1a0a12', a: '#d4a437', b: '#ff5c8a' },
  sakura: { bg: '#1c1118', a: '#ff7eb6', b: '#ffc2d9' },
  glacier: { bg: '#08141c', a: '#38bdf8', b: '#a5f3fc' },
  matrix: { bg: '#040b06', a: '#22ff77', b: '#b6ff3d' },
  nebula: { bg: '#120a22', a: '#a855f7', b: '#f472b6' },
  volcano: { bg: '#150a0a', a: '#ff4d2e', b: '#ffb020' },
};

export function iconSvg(key: string, size = 512): string {
  const p = ICON_PALETTES[key] ?? ICON_PALETTES.kan;
  const id = 'k' + key;
  const k = 'M168 118v276M168 262l168-144M214 232l128 162';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512">
<defs>
<linearGradient id="${id}g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${p.a}"/><stop offset="1" stop-color="${p.b}"/></linearGradient>
<radialGradient id="${id}r" cx=".28" cy=".18" r="1"><stop offset="0" stop-color="${p.a}" stop-opacity=".45"/><stop offset=".6" stop-color="${p.bg}" stop-opacity="0"/></radialGradient>
<filter id="${id}f" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="14"/></filter>
</defs>
<rect width="512" height="512" rx="116" fill="${p.bg}"/>
<rect width="512" height="512" rx="116" fill="url(#${id}r)"/>
<rect x="10" y="10" width="492" height="492" rx="106" fill="none" stroke="url(#${id}g)" stroke-opacity=".55" stroke-width="6"/>
<g filter="url(#${id}f)" opacity=".75"><path d="${k}" fill="none" stroke="url(#${id}g)" stroke-width="58" stroke-linecap="round" stroke-linejoin="round"/></g>
<path d="${k}" fill="none" stroke="url(#${id}g)" stroke-width="58" stroke-linecap="round" stroke-linejoin="round"/>
<circle cx="380" cy="130" r="22" fill="${p.b}"/>
</svg>`;
}

const svgUrl = (key: string) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(iconSvg(key));

function setLink(rel: string, href: string, type?: string, sizes?: string) {
  let el = document.querySelector<HTMLLinkElement>(`link[rel="${rel}"][data-kix-icon]`);
  if (!el) { el = document.createElement('link'); el.rel = rel; el.setAttribute('data-kix-icon', '1'); document.head.appendChild(el); }
  if (type) el.type = type;
  if (sizes) el.setAttribute('sizes', sizes);
  el.href = href;
}

let token = 0;
let pngNow = '';
/** The current themed icon as a PNG data URL (192px) - for notifications. Empty until the first draw finishes. */
export const themedPngUrl = () => pngNow;

function drawPng(key: string, size: number): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const c = document.createElement('canvas'); c.width = c.height = size;
        c.getContext('2d')!.drawImage(img, 0, 0, size, size);
        resolve(c.toDataURL('image/png'));
      } catch { resolve(''); }
    };
    img.onerror = () => resolve('');
    img.src = svgUrl(key);
  });
}

// ---- Install icon (home screen / desktop): a per-theme web manifest built on the fly from the real one. ----
let manifestHref = '';
let baseManifest: Promise<any> | null = null;
let lastBlob = '';
let manifestTimer: number | undefined;
function loadBaseManifest() {
  if (baseManifest) return baseManifest;
  const link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
  manifestHref = link?.href || '';
  baseManifest = manifestHref ? fetch(manifestHref).then((r) => r.json()).catch(() => null) : Promise.resolve(null);
  return baseManifest;
}
function scheduleManifest(key: string, my: number) {
  window.clearTimeout(manifestTimer);
  manifestTimer = window.setTimeout(async () => {
    try {
      const base = await loadBaseManifest();
      if (!base || my !== token) return;
      const [p192, p512] = await Promise.all([drawPng(key, 192), drawPng(key, 512)]);
      if (!p192 || !p512 || my !== token) return;
      const abs = (u?: string) => (u ? new URL(u, manifestHref).href : u);
      const pal = ICON_PALETTES[key] ?? ICON_PALETTES.kan;
      const m = { ...base, theme_color: pal.bg, background_color: pal.bg } as any;
      m.start_url = abs(base.start_url || '.'); m.scope = abs(base.scope || '.'); if (base.id) m.id = abs(base.id);
      m.icons = [
        { src: p192, sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: p512, sizes: '512x512', type: 'image/png', purpose: 'any' },
      ];
      if (Array.isArray(m.shortcuts)) m.shortcuts = m.shortcuts.map((x: any) => { const { icons, ...rest } = x; return { ...rest, url: abs(x.url) }; });
      const url = URL.createObjectURL(new Blob([JSON.stringify(m)], { type: 'application/manifest+json' }));
      const link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
      if (link) link.href = url;
      if (lastBlob) URL.revokeObjectURL(lastBlob);
      lastBlob = url;
    } catch { /* keep the normal manifest */ }
  }, 800);
}

/** Tells the service worker which icon notifications should use (it cannot read localStorage or draw). */
function sendToSw(png: string) {
  try {
    if (!png || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker.getRegistration().then((r) => (r?.active || navigator.serviceWorker.controller)?.postMessage({ kix: 'theme-icon', png })).catch(() => undefined);
  } catch { /* ignore */ }
}

/** Call whenever the theme changes. Safe to call many times. */
export function applyThemeIcon(key: string) {
  if (typeof document === 'undefined') return;
  const my = ++token;
  document.querySelectorAll('link[rel="icon"]:not([data-kix-icon]),link[rel="apple-touch-icon"]:not([data-kix-icon])').forEach(l => l.remove());
  setLink('icon', svgUrl(key), 'image/svg+xml'); // tab icon: instant
  // iOS needs a PNG for the home-screen icon, and notifications need a PNG too, so draw the SVG onto a canvas.
  drawPng(key, 180).then((png) => { if (my === token && png) setLink('apple-touch-icon', png, undefined, '180x180'); });
  drawPng(key, 192).then((png) => { if (my === token && png) { pngNow = png; sendToSw(png); } });
  scheduleManifest(key, my);
}

/** Same icon as a data URL, for the in-app logo (<img src=...>). */
export const themedLogoUrl = (key: string) => svgUrl(key);
