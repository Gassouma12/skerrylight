/** Tide card illustrations: one night coast, five scenes, the same moon, palette and paper grain. */
import type { TideKind } from '@engine';
import { Noise, stream } from './noise.ts';

export const CARD_W = 300, CARD_H = 400;
type C2 = CanvasRenderingContext2D;
const P = { ink: '#0b1a22', deep: '#12303a', sea: '#1d4a52', foam: '#cfe5d8', stone: '#46545a', stoneLit: '#8f9a94', wood: '#6a482d', woodLit: '#b07d4c', lamp: '#ffcf7e', ember: '#e2703a', sand: '#b99a6b' };

export function tideArt(kind: TideKind): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = CARD_W * 1.5; cv.height = CARD_H * 1.5;
  const c = cv.getContext('2d')!;
  c.scale(1.5, 1.5);
  const seed = { watch: 11, spring: 22, salvage: 33, toll: 44, cove: 55 }[kind];
  const N = new Noise(seed), rnd = stream(seed);
  const W = CARD_W, H = CARD_H;
  const poly = (fill: string | CanvasGradient, pts: [number, number][]) => { c.fillStyle = fill; c.beginPath(); pts.forEach((p, i) => (i ? c.lineTo(...p) : c.moveTo(...p))); c.closePath(); c.fill(); };
  const grad = (y0: number, y1: number, ...s: string[]) => { const g = c.createLinearGradient(0, y0, 0, y1); s.forEach((x, i) => g.addColorStop(i / (s.length - 1), x)); return g; };
  const glow = (x: number, y: number, r: number, col = '255,196,104', a = 0.85) => { const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, `rgba(${col},${a})`); g.addColorStop(0.4, `rgba(${col},${a * 0.3})`); g.addColorStop(1, `rgba(${col},0)`); c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2); };
  const ridge = (y: number, amp: number, f: number, fill: string | CanvasGradient, off = 0) => { const p: [number, number][] = [[0, H]]; for (let x = 0; x <= W; x += 3) p.push([x, y + N.fbm(x * f + off, off, 4) * amp]); p.push([W, H]); poly(fill, p); };
  const wave = (y: number, amp: number, len: number, fill: string | CanvasGradient, crest: string, ph = 0) => {
    const f = (x: number) => y + Math.sin(x / len + ph) * amp + N.at(x * 0.03, y) * amp * 0.7;
    const p: [number, number][] = [[0, H]]; for (let x = 0; x <= W; x += 3) p.push([x, f(x)]); p.push([W, H]); poly(fill, p);
    c.strokeStyle = crest; c.lineWidth = 1.6; c.beginPath(); for (let x = 0; x <= W; x += 3) c.lineTo(x, f(x)); c.stroke();
  };
  const moon = (x: number, y: number, r: number) => {
    glow(x, y, r * 4.4, '205,226,214', 0.55);
    c.fillStyle = '#f3ecd2'; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
    c.save(); c.clip(); for (let i = 0; i < 9; i++) { c.fillStyle = 'rgba(160,160,140,.28)'; c.beginPath(); c.arc(x + (rnd() - 0.5) * r * 1.7, y + (rnd() - 0.5) * r * 1.7, r * (0.1 + rnd() * 0.24), 0, 7); c.fill(); } c.restore();
  };
  const glitter = (x: number, y0: number, y1: number, col: string) => { for (let y = y0; y < y1; y += 5) { const w = 5 + (y - y0) * 0.22 + rnd() * 14; c.fillStyle = col; c.globalAlpha = 0.2 + rnd() * 0.55; c.fillRect(x - w / 2 + (rnd() - 0.5) * 12, y, w, 1.8); } c.globalAlpha = 1; };

  c.fillStyle = grad(0, H * 0.62, '#0d2030', '#24505a', '#8a7a62', '#d98f56'); c.fillRect(0, 0, W, H);
  for (let i = 0; i < 90; i++) { c.fillStyle = `rgba(255,248,224,${0.2 + rnd() * 0.7})`; const s = rnd() * 1.5; c.fillRect(rnd() * W, rnd() * rnd() * 190, s, s); }

  if (kind === 'watch') {
    moon(228, 74, 25); ridge(222, 60, 0.012, '#35555a'); ridge(256, 44, 0.02, '#1f3b42', 9);
    c.fillStyle = grad(286, H, P.sea, P.ink); c.fillRect(0, 286, W, H); glitter(228, 292, 392, '#e9e2c0');
    poly(grad(210, H, P.stoneLit, P.stone, P.ink), [[0, 268], [52, 246], [104, 250], [156, 262], [176, 300], [190, H], [0, H]]);
    for (let i = 0; i < 26; i++) { c.fillStyle = `rgba(8,18,24,${0.15 + rnd() * 0.3})`; const x = rnd() * 160, y = 268 + rnd() * 130; poly(c.fillStyle as string, [[x, y], [x + 16 + rnd() * 20, y + 4], [x + 8, y + 12 + rnd() * 16]]); }
    const t = c.createLinearGradient(66, 0, 144, 0); t.addColorStop(0, '#b3ab97'); t.addColorStop(0.45, '#6f7773'); t.addColorStop(1, '#232f35');
    poly(t, [[78, 256], [86, 120], [126, 120], [136, 256]]); c.fillStyle = t; c.fillRect(76, 98, 62, 24);
    for (let i = 0; i < 4; i++) c.fillRect(76 + i * 17, 88, 11, 12);
    c.strokeStyle = 'rgba(10,20,26,.35)'; c.lineWidth = 1; for (let y = 130; y < 254; y += 11) { c.beginPath(); c.moveTo(80, y); c.lineTo(134, y); c.stroke(); for (let x = 84 + (y % 22); x < 132; x += 16) { c.beginPath(); c.moveTo(x, y); c.lineTo(x, y + 11); c.stroke(); } }
    for (const [x, y] of [[106, 150], [106, 196]] as const) { glow(x, y, 26); c.fillStyle = P.lamp; c.fillRect(x - 4, y - 8, 8, 15); }
    glow(107, 74, 96); glow(107, 76, 36, '255,120,50', 1);
    for (let i = 0; i < 9; i++) { c.fillStyle = ['#ffe9a8', '#ffb347', '#e2602c'][i % 3]!; const x = 107 + (rnd() - 0.5) * 22; c.beginPath(); c.moveTo(x - 7, 90); c.quadraticCurveTo(x - 9, 74, x + (rnd() - 0.5) * 8, 50 + rnd() * 20); c.quadraticCurveTo(x + 9, 76, x + 7, 90); c.fill(); }
  } else if (kind === 'spring') {
    moon(150, 92, 48); ridge(232, 34, 0.014, '#2a4c53');
    c.fillStyle = grad(240, H, P.sea, P.ink); c.fillRect(0, 240, W, H); glitter(150, 246, 330, '#f3ecd2');
    // The surge lifts from the right and curls over a new causeway.
    const g = c.createLinearGradient(300, 130, 90, 330); g.addColorStop(0, '#9fd0c4'); g.addColorStop(0.35, '#3f8c8c'); g.addColorStop(1, '#123640');
    c.fillStyle = g; c.beginPath(); c.moveTo(W, 118); c.bezierCurveTo(214, 98, 138, 140, 118, 206); c.bezierCurveTo(150, 176, 186, 186, 186, 222); c.bezierCurveTo(176, 286, 92, 316, 0, 322); c.lineTo(0, H); c.lineTo(W, H); c.fill();
    c.strokeStyle = 'rgba(223,243,230,.55)'; c.lineWidth = 1.6; for (let i = 0; i < 11; i++) { c.beginPath(); c.moveTo(W, 134 + i * 17); c.bezierCurveTo(230, 122 + i * 17, 178 + i * 2, 160 + i * 14, 196 - i * 6, 232 + i * 10); c.stroke(); }
    c.fillStyle = P.foam; for (let i = 0; i < 90; i++) { const u = rnd(), x = W - u * 184, y = 118 - Math.sin(u * 2.2) * 14 + u * u * 96; c.globalAlpha = 0.5 + rnd() * 0.5; c.beginPath(); c.arc(x + (rnd() - 0.5) * 16, y + (rnd() - 0.4) * 15, 1.5 + rnd() * 6, 0, 7); c.fill(); } c.globalAlpha = 1;
    for (let i = 0; i < 15; i++) { const u = i / 14, y = 392 - u * 92, w = 78 - u * 52, x = 62 + u * 52; poly(i % 2 ? P.woodLit : P.wood, [[x - w / 2, y], [x + w / 2, y], [x + w / 2 - 3, y - 5.4], [x - w / 2 + 3, y - 5.4]]); }
    for (const [x, y] of [[26, 366], [112, 356], [88, 306]] as const) { c.fillStyle = P.ink; c.fillRect(x - 2, y - 22, 4, 24); glow(x, y - 24, 24); c.fillStyle = P.lamp; c.beginPath(); c.arc(x, y - 24, 4, 0, 7); c.fill(); }
  } else if (kind === 'salvage') {
    moon(64, 66, 22); ridge(236, 40, 0.012, '#2e4f55'); c.fillStyle = grad(250, H, P.sea, P.ink); c.fillRect(0, 250, W, H); glitter(64, 256, 330, '#efe6c6');
    c.save(); c.translate(168, 258); c.rotate(-0.3);
    poly(grad(-60, 60, '#a5764a', '#573821', '#23150c'), [[-104, -34], [96, -50], [118, -76], [104, 26], [-70, 60], [-96, 16]]);
    c.strokeStyle = 'rgba(20,10,4,.6)'; c.lineWidth = 1.7; for (let i = 0; i < 6; i++) { c.beginPath(); c.moveTo(-100 + i * 5, -22 + i * 14); c.lineTo(108, -40 + i * 13); c.stroke(); }
    c.fillStyle = '#0a0d10'; c.beginPath(); c.moveTo(-34, -20); c.lineTo(-6, -30); c.lineTo(10, -4); c.lineTo(22, 12); c.lineTo(-8, 22); c.lineTo(-20, 8); c.lineTo(-42, 12); c.fill(); glow(-10, -2, 34, '255,176,84', 0.6);
    c.strokeStyle = P.wood; c.lineWidth = 7; c.beginPath(); c.moveTo(20, -44); c.lineTo(34, -168); c.stroke(); c.lineWidth = 4; c.beginPath(); c.moveTo(-18, -122); c.lineTo(78, -140); c.stroke();
    c.fillStyle = 'rgba(214,202,170,.88)'; c.beginPath(); c.moveTo(-14, -118); c.lineTo(74, -136); c.quadraticCurveTo(58, -104, 66, -72); c.lineTo(50, -86); c.lineTo(38, -62); c.lineTo(24, -84); c.lineTo(8, -60); c.quadraticCurveTo(2, -92, -14, -118); c.fill();
    c.restore();
    wave(300, 7, 21, grad(290, H, '#2c646a', P.ink), P.foam, 1); wave(334, 8, 27, grad(326, H, '#1c4850', P.ink), 'rgba(207,229,216,.7)', 3);
    for (const [x, y, s, a] of [[54, 318, 32, -0.2], [102, 350, 25, 0.24], [246, 344, 28, 0.1]] as const) { c.save(); c.translate(x, y); c.rotate(a); c.fillStyle = grad(-s / 2, s / 2, P.woodLit, P.wood); c.fillRect(-s / 2, -s / 2, s, s); c.strokeStyle = '#3a2413'; c.lineWidth = 2.6; c.strokeRect(-s / 2 + 2, -s / 2 + 2, s - 4, s - 4); c.beginPath(); c.moveTo(-s / 2 + 3, -s / 2 + 3); c.lineTo(s / 2 - 3, s / 2 - 3); c.stroke(); c.restore(); }
    wave(364, 7, 24, grad(356, H, '#153a43', P.ink), 'rgba(207,229,216,.5)', 5);
  } else if (kind === 'toll') {
    moon(150, 62, 20); ridge(216, 40, 0.013, '#33555a'); c.fillStyle = grad(238, H, P.sea, P.ink); c.fillRect(0, 238, W, H); glitter(150, 244, 392, '#f0e6c4');
    for (const s of [-1, 1]) {
      const x = 150 + s * 108; const g = c.createLinearGradient(x - 34, 0, x + 34, 0); g.addColorStop(0, '#b9ae98'); g.addColorStop(0.5, '#707672'); g.addColorStop(1, '#212c32');
      poly(g, [[x - 26, 150], [x + 26, 150], [x + 36, H], [x - 36, H]]); c.fillStyle = g; c.fillRect(x - 32, 136, 64, 17); c.strokeStyle = 'rgba(10,20,26,.35)'; for (let y = 168; y < H; y += 17) { c.beginPath(); c.moveTo(x - 32, y); c.lineTo(x + 32, y); c.stroke(); }
      glow(x, 116, 62); c.fillStyle = P.ink; c.fillRect(x - 11, 102, 22, 32); c.fillStyle = P.lamp; c.fillRect(x - 7, 108, 14, 20);
    }
    for (let i = 0; i < 17; i++) { const u = i / 16, x = 70 + u * 160, y = 196 + Math.sin(u * Math.PI) * 74, a = Math.cos(u * Math.PI) * 0.72; c.save(); c.translate(x, y); c.rotate(a); c.strokeStyle = '#1a2227'; c.lineWidth = 6.5; const flat = i % 2 ? 3 : 7.5; c.beginPath(); c.ellipse(0, 0, 9, flat, 0, 0, 7); c.stroke(); c.strokeStyle = '#aab0a6'; c.lineWidth = 2.6; c.beginPath(); c.ellipse(-0.8, -1, 9, flat, 0, 0, 7); c.stroke(); c.restore(); }
    // A trader waits behind the chain.
    c.fillStyle = '#14242a'; c.beginPath(); c.moveTo(112, 318); c.quadraticCurveTo(150, 346, 190, 318); c.lineTo(182, 338); c.quadraticCurveTo(150, 352, 120, 338); c.fill();
    c.fillStyle = '#d8c9a4'; poly('#d8c9a4', [[150, 236], [184, 306], [152, 312]]); poly('#a8936a', [[147, 246], [147, 310], [120, 302]]); glow(120, 316, 26);
    wave(346, 5, 22, 'rgba(18,50,58,.75)', 'rgba(207,229,216,.5)', 2);
  } else {
    // Looking out through the mouth of a cave.
    moon(168, 118, 26); c.fillStyle = grad(206, 330, '#4a7f80', '#123a42'); c.fillRect(0, 206, W, H); glitter(168, 212, 318, '#f3ecd2'); ridge(208, 22, 0.02, '#27474d');
    c.fillStyle = grad(206, H, 'rgba(47,104,106,.0)', P.ink); c.fillRect(0, 206, W, H);
    poly(grad(300, H, P.sand, '#4b3a24'), [[40, H], [72, 340], [130, 318], [206, 326], [262, 352], [280, H]]);
    c.fillStyle = grad(0, H, '#1a2a31', '#0c161b'); c.beginPath(); c.rect(0, 0, W, H); c.moveTo(38, H);
    for (let i = 0; i <= 44; i++) { const a = Math.PI + (i / 44) * Math.PI, k = 1 + 0.09 * N.at(i * 0.5, 3) + 0.05 * N.at(i * 1.7, 9); c.lineTo(154 + Math.cos(a) * 116 * k, 226 + Math.sin(a) * 178 * k); }
    c.lineTo(272, H); c.closePath(); c.fill('evenodd');
    for (let i = 0; i < 46; i++) { const a = Math.PI * (1 + rnd()), d = 1.06 + rnd() * 0.5, x = 154 + Math.cos(a) * 116 * d, y = 226 + Math.sin(a) * 178 * d; poly(`rgba(${120 + rnd() * 50},${130 + rnd() * 30},${125 + rnd() * 20},${0.06 + rnd() * 0.14})`, [[x, y], [x + 22 * rnd() + 6, y + 6], [x + 6, y + 26 * rnd() + 8]]); }
    c.fillStyle = '#1b130c'; c.beginPath(); c.moveTo(92, 330); c.quadraticCurveTo(140, 366, 204, 322); c.lineTo(192, 350); c.quadraticCurveTo(142, 374, 104, 352); c.fill(); c.strokeStyle = P.woodLit; c.lineWidth = 3; c.beginPath(); c.moveTo(92, 330); c.quadraticCurveTo(140, 366, 204, 322); c.stroke();
    glow(150, 316, 74); c.fillStyle = P.ink; c.fillRect(143, 300, 14, 28); c.fillStyle = P.lamp; c.fillRect(146, 306, 8, 16);
    for (const [x, y] of [[226, 366], [240, 372], [234, 360]] as const) { c.fillStyle = '#e9b44f'; c.beginPath(); c.ellipse(x, y, 7, 4, 0, 0, 7); c.fill(); }
  }
  // Paper grain and a soft vignette tie the set together.
  const img = c.getImageData(0, 0, cv.width, cv.height), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const p = i >> 2, g = (rnd() - 0.5) * 15 + N.at((p % cv.width) * 0.05, ((p / cv.width) | 0) * 0.6) * 5; d[i]! += g; d[i + 1]! += g; d[i + 2]! += g; }
  c.putImageData(img, 0, 0);
  const v = c.createRadialGradient(W / 2, H * 0.45, W * 0.4, W / 2, H / 2, H * 0.72); v.addColorStop(0, 'rgba(6,12,18,0)'); v.addColorStop(1, 'rgba(6,12,18,.62)'); c.fillStyle = v; c.fillRect(0, 0, W, H);
  return cv;
}
