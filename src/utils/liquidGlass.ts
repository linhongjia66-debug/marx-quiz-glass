/**
 * Physics-based Apple Liquid Glass SVG Displacement & Specular Engine
 * Inspired by archisvaze/liquid-glass (MIT License).
 * Computes Snell's law refraction over a convex squircle bezel for Chromium browsers,
 * with graceful high-clarity frosted glass fallback for Safari & Firefox.
 */

export function isChromiumBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  return /Chrome|Chromium|Edg|Brave|Arc/i.test(ua) && !/Firefox/i.test(ua);
}

const convexSquircle = (x: number) => Math.pow(1 - Math.pow(1 - x, 4), 0.25);

function calcRefractionProfile(
  glassThickness: number,
  bezelWidth: number,
  ior: number,
  samples = 64
): Float64Array {
  const eta = 1 / ior;
  const profile = new Float64Array(samples);
  for (let i = 0; i < samples; i++) {
    const x = i / samples;
    const y = convexSquircle(x);
    const dx = x < 1 ? 0.0001 : -0.0001;
    const deriv = (convexSquircle(x + dx) - y) / dx;
    const mag = Math.hypot(deriv, 1);
    const nx = -deriv / mag;
    const ny = -1 / mag;
    const k = 1 - eta * eta * (1 - ny * ny);
    if (k < 0) continue;
    const sq = Math.sqrt(k);
    const rx = -(eta * ny + sq) * nx;
    const ry = eta - (eta * ny + sq) * ny;
    profile[i] = rx * ((y * bezelWidth + glassThickness) / ry);
  }
  return profile;
}

function generateDisplacementDataUrl(
  w: number,
  h: number,
  radius: number,
  bezelWidth: number,
  profile: Float64Array,
  maxDisp: number
): string {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  const img = ctx.createImageData(w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    d[i] = 128;
    d[i + 1] = 128;
    d[i + 2] = 0;
    d[i + 3] = 255;
  }

  const r = radius;
  const rSq = r * r;
  const r1Sq = (r + 1) * (r + 1);
  const rBSq = Math.max(r - bezelWidth, 0) ** 2;
  const wB = w - r * 2;
  const hB = h - r * 2;
  const S = profile.length;

  for (let y1 = 0; y1 < h; y1++) {
    for (let x1 = 0; x1 < w; x1++) {
      const x = x1 < r ? x1 - r : x1 >= w - r ? x1 - r - wB : 0;
      const y = y1 < r ? y1 - r : y1 >= h - r ? y1 - r - hB : 0;
      const dSq = x * x + y * y;
      if (dSq > r1Sq || dSq < rBSq || dSq === 0) continue;
      const dist = Math.sqrt(dSq);
      const op = dSq < rSq ? 1 : 1 - (dist - r);
      if (op <= 0) continue;
      const fromSide = r - dist;
      const bi = Math.min(((fromSide / bezelWidth) * S) | 0, S - 1);
      const disp = profile[bi] || 0;
      const idx = (y1 * w + x1) * 4;
      d[idx] = (128 + (-(x / dist) * disp / maxDisp) * 127 * op + 0.5) | 0;
      d[idx + 1] = (128 + (-(y / dist) * disp / maxDisp) * 127 * op + 0.5) | 0;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL();
}

function generateSpecularDataUrl(
  w: number,
  h: number,
  radius: number,
  bezelWidth: number,
  angle = Math.PI / 3
): string {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  const img = ctx.createImageData(w, h);
  const d = img.data;

  const r = radius;
  const rSq = r * r;
  const r1Sq = (r + 1) * (r + 1);
  const rBSq = Math.max(r - bezelWidth, 0) ** 2;
  const wB = w - r * 2;
  const hB = h - r * 2;
  const sv0 = Math.cos(angle);
  const sv1 = Math.sin(angle);

  for (let y1 = 0; y1 < h; y1++) {
    for (let x1 = 0; x1 < w; x1++) {
      const x = x1 < r ? x1 - r : x1 >= w - r ? x1 - r - wB : 0;
      const y = y1 < r ? y1 - r : y1 >= h - r ? y1 - r - hB : 0;
      const dSq = x * x + y * y;
      if (dSq > r1Sq || dSq < rBSq || dSq === 0) continue;
      const dist = Math.sqrt(dSq);
      const op = dSq < rSq ? 1 : 1 - (dist - r);
      if (op <= 0) continue;
      const fromSide = r - dist;
      const dot = Math.abs((x / dist) * sv0 + (-y / dist) * sv1);
      const edge = Math.sqrt(Math.max(0, 1 - (1 - fromSide) ** 2));
      const coeff = dot * edge;
      const col = (255 * coeff) | 0;
      const idx = (y1 * w + x1) * 4;
      d[idx] = col;
      d[idx + 1] = col;
      d[idx + 2] = col;
      d[idx + 3] = (col * coeff * op) | 0;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL();
}

export interface GlassFilterSpec {
  id: string;
  width: number;
  height: number;
  radius: number;
  bezel: number;
  blur?: number;
  intensity?: 'subtle' | 'regular' | 'vivid';
}

const filterXmlCache = new Map<string, string>();
const activeFilters = new Map<string, string>();
let defsContainer: SVGDefsElement | null = null;
let flushScheduled = false;

function ensureDefsContainer(): SVGDefsElement {
  if (defsContainer && document.body.contains(defsContainer)) return defsContainer;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', '0');
  svg.setAttribute('height', '0');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('color-interpolation-filters', 'sRGB');
  svg.style.position = 'absolute';
  svg.style.overflow = 'hidden';
  svg.style.pointerEvents = 'none';
  const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
  svg.appendChild(defs);
  document.body.appendChild(svg);
  defsContainer = defs;
  return defs;
}

function scheduleFlush() {
  if (flushScheduled) return;
  flushScheduled = true;
  requestAnimationFrame(() => {
    flushScheduled = false;
    const defs = ensureDefsContainer();
    defs.innerHTML = Array.from(activeFilters.values()).join('');
  });
}

export function registerGlassFilter(spec: GlassFilterSpec): string | null {
  if (!isChromiumBrowser()) return null;
  const w = Math.max(24, Math.round(spec.width));
  const h = Math.max(24, Math.round(spec.height));
  const radius = Math.floor(Math.min(spec.radius, w / 2, h / 2));
  const bezel = Math.max(4, Math.min(spec.bezel, radius - 1, Math.min(w, h) / 2 - 1));
  const intensity = spec.intensity ?? 'regular';
  const blur = spec.blur ?? (intensity === 'vivid' ? 3.5 : intensity === 'subtle' ? 8 : 6);

  const cacheKey = `${w}x${h}:${radius}:${bezel}:${blur}:${intensity}`;
  let inner = filterXmlCache.get(cacheKey);
  if (!inner) {
    const glassThick = intensity === 'vivid' ? 62 : 52;
    const ior = intensity === 'vivid' ? 2.3 : 2.0;
    const scaleRatio = intensity === 'vivid' ? 0.78 : intensity === 'subtle' ? 0.52 : 0.65;
    const specOpacity = intensity === 'vivid' ? 0.52 : 0.42;
    const specSat = intensity === 'vivid' ? 1.7 : 1.4;

    const profile = calcRefractionProfile(glassThick, bezel, ior, 64);
    const maxDisp = Math.max(...Array.from(profile).map(Math.abs)) || 1;
    const dispUrl = generateDisplacementDataUrl(w, h, radius, bezel, profile, maxDisp);
    const specUrl = generateSpecularDataUrl(w, h, radius, Math.min(bezel * 2, radius));
    const scale = (maxDisp * scaleRatio).toFixed(2);

    inner = `
      <feGaussianBlur in="SourceGraphic" stdDeviation="${blur}" result="b" />
      <feImage href="${dispUrl}" x="0" y="0" width="${w}" height="${h}" result="dm" />
      <feDisplacementMap in="b" in2="dm" scale="${scale}" xChannelSelector="R" yChannelSelector="G" result="dp" />
      <feColorMatrix in="dp" type="saturate" values="${specSat}" result="ds" />
      <feImage href="${specUrl}" x="0" y="0" width="${w}" height="${h}" result="sp" />
      <feComposite in="ds" in2="sp" operator="in" result="sm" />
      <feComponentTransfer in="sp" result="sf"><feFuncA type="linear" slope="${specOpacity}" /></feComponentTransfer>
      <feBlend in="sm" in2="dp" mode="normal" result="ws" />
      <feBlend in="sf" in2="ws" mode="normal" />
    `;
    // Keep cache bounded to prevent memory growth across window resizes
    if (filterXmlCache.size > 48) {
      const oldest = filterXmlCache.keys().next().value;
      if (oldest) filterXmlCache.delete(oldest);
    }
    filterXmlCache.set(cacheKey, inner);
  }

  const markup = `<filter id="${spec.id}" x="0%" y="0%" width="100%" height="100%">${inner}</filter>`;
  if (activeFilters.get(spec.id) !== markup) {
    activeFilters.set(spec.id, markup);
    scheduleFlush();
  }
  return `url(#${spec.id})`;
}

export function unregisterGlassFilter(id: string) {
  if (activeFilters.delete(id)) {
    scheduleFlush();
  }
}
