import { Application, Container, Mesh, MeshGeometry, Shader, Sprite, Texture } from 'pixi.js';
import { CONFIG, topologyOf } from '@engine';
import type { GameEvent, PublicState, Topology } from '@engine';
import { loadBoardArt } from '../art/assets.ts';
import type { BoardArt } from '../art/assets.ts';
import { stream } from '../art/noise.ts';
import * as S from '../art/sprites.ts';
import { Motion, ease } from './motion.ts';
import { WATER_FRAGMENT, WATER_VERTEX } from './water.ts';

export type TargetKind = 'corner' | 'edge' | 'tile';
export interface Targets { kind: TargetKind; ids: number[]; piece: 'road' | 'settlement' | 'city' | 'robber'; colour: number }
export interface Queued { t: 'road' | 'settlement' | 'city'; at: number }
export interface Insets { top: number; right: number; bottom: number; left: number }

/** Resolution of the piece sprites, in pixels per board unit. Set from the screen, so small screens don't shrink big pictures to mush. */
let PX = 260;
let PX_ROBBER = 312;
const WORLD = 26;

export class BoardView {
  readonly motion = new Motion();
  readonly topo: Topology;
  private app: Application;
  private host: HTMLElement;
  private art: BoardArt;
  private colours: number[];
  private world = new Container();
  private layer = { ground: new Container(), harbours: new Container(), dim: new Container(), roads: new Container(), tokens: new Container(), marks: new Container(), pieces: new Container(), robber: new Container(), fx: new Container() };
  private water!: Shader;
  private lampCanvas = document.createElement('canvas');
  private lampTexture!: Texture;
  private textures = new Map<string, Texture>();
  private roads = new Map<number, Sprite>();
  private buildings = new Map<number, { sprite: Sprite; glow: Sprite; city: boolean; p: number }>();
  private tokens = new Map<number, Sprite>();
  private robber!: Sprite;
  private dim!: Sprite;
  private sparks: { s: Sprite; phase: number; rate: number }[] = [];
  private marks: { sprite: Sprite; id: number }[] = [];
  private targets: Targets | null = null;
  private ghost: Sprite | null = null;
  private queued: Sprite[] = [];
  private hovered: number | null = null;
  private clock = 0;
  private slow = 0;
  private insets: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
  private camera = { x: 0, y: 0, zoom: 80 };
  private fitted = true;
  private tokenScale = 1;
  private pulsing = 0;
  private observer: ResizeObserver;
  private pointers = new Map<number, { x: number; y: number }>();
  private drag: { x: number; y: number; moved: boolean; pinch: number } | null = null;
  private off: (() => void)[] = [];
  /** `sure` is false for a first touch, which asks the player to confirm. */
  onPick: (id: number, sure: boolean) => void = () => {};
  onCamera: () => void = () => {};

  static async create(host: HTMLElement, pub: PublicState, colours: number[], onProgress: (share: number) => void): Promise<BoardView> {
    const art = await loadBoardArt(pub.mapId, pub.seed, pub.terrain, onProgress);
    const fit = (Math.min(host.clientWidth, host.clientHeight * 1.1) || 800) / art.bounds.w;
    PX = Math.round(Math.min(260, Math.max(130, fit * Math.min(devicePixelRatio || 1, 2) * 1.5)));
    PX_ROBBER = Math.round(PX * 1.2);
    const app = new Application();
    const coarse = matchMedia('(pointer: coarse)').matches;
    await app.init({ background: 0x1a5678, antialias: true, autoDensity: true, preference: 'webgl', resolution: Math.min(devicePixelRatio || 1, coarse ? 1.75 : 2), width: host.clientWidth || 800, height: host.clientHeight || 600 });
    return new BoardView(host, app, art, pub, colours);
  }

  private constructor(host: HTMLElement, app: Application, art: BoardArt, pub: PublicState, colours: number[]) {
    this.host = host; this.app = app; this.art = art; this.colours = colours;
    this.topo = topologyOf(pub.mapId);
    this.motion.still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    host.prepend(app.canvas);
    app.canvas.style.touchAction = 'none';
    app.stage.addChild(this.world);
    this.buildWater();
    const l = this.layer;
    l.pieces.sortableChildren = true;
    this.world.addChild(l.ground, l.harbours, l.dim, l.roads, l.tokens, l.marks, l.pieces, l.robber, l.fx);
    for (const g of art.ground) {
      const picture = Texture.from(g.image);
      picture.source.autoGenerateMipmaps = true;
      const s = new Sprite(picture);
      s.position.set(g.x, g.y); s.scale.set(1 / g.ppu);
      l.ground.addChild(s);
    }
    for (const h of this.topo.harbours) {
      const e = this.topo.edges[h.edge]!;
      const rate = h.trade === 'general' ? CONFIG.trade.general : CONFIG.trade.matching;
      const s = this.sprite(`harbour${h.edge}`, () => S.harbourSprite(h.trade, rate, h.dx, h.dy, PX), PX);
      s.position.set(e.x, e.y);
      l.harbours.addChild(s);
    }
    for (const t of this.topo.tiles) {
      const n = pub.tokens[t.id]!;
      if (n) {
        const s = this.sprite(`token${n}`, () => S.tokenSprite(n, PX));
        s.position.set(t.x, t.y);
        this.tokens.set(t.id, s);
        l.tokens.addChild(s);
      }
      if (pub.terrain[t.id] === 'mountains') this.addGlints(t.x, t.y, t.id);
    }
    this.dim = this.sprite('dim', () => S.hexDim(180), 180);
    l.dim.addChild(this.dim);
    this.robber = this.sprite('robber', () => S.robberSprite(PX_ROBBER), PX_ROBBER);
    l.robber.addChild(this.robber);

    this.sync(pub);
    this.listen();
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(host);
    this.resize();
    app.ticker.add((t) => this.frame(t.deltaMS));
  }

  // ------------------------------------------------------------ drawing
  private texture(key: string, make: () => HTMLCanvasElement): Texture {
    let t = this.textures.get(key);
    if (!t) {
      this.textures.set(key, (t = Texture.from(make())));
      t.source.autoGenerateMipmaps = true;
    }
    return t;
  }
  private sprite(key: string, make: () => HTMLCanvasElement, px = PX): Sprite {
    const s = new Sprite(this.texture(key, make));
    s.anchor.set(0.5); s.scale.set(1 / px);
    return s;
  }
  private buildWater(): void {
    const { coast } = this.art;
    this.lampCanvas.width = this.lampCanvas.height = 256;
    this.lampTexture = Texture.from(this.lampCanvas);
    this.water = Shader.from({
      gl: { vertex: WATER_VERTEX, fragment: WATER_FRAGMENT },
      resources: {
        uShore: Texture.from(this.art.shore).source,
        uLamps: this.lampTexture.source,
        sea: {
          uTime: { value: 0, type: 'f32' },
          uWorld: { value: new Float32Array([-WORLD, -WORLD, WORLD * 2, WORLD * 2]), type: 'vec4<f32>' },
          uCoast: { value: new Float32Array([coast.x, coast.y, coast.w, coast.h]), type: 'vec4<f32>' },
        },
      },
    });
    const geometry = new MeshGeometry({
      positions: new Float32Array([-WORLD, -WORLD, WORLD, -WORLD, WORLD, WORLD, -WORLD, WORLD]),
      uvs: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]),
      indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
    });
    this.world.addChild(new Mesh({ geometry, shader: this.water }));
  }
  private paintLamps(): void {
    const c = this.lampCanvas.getContext('2d')!;
    const { coast } = this.art, k = 256 / coast.w, ky = 256 / coast.h;
    c.globalCompositeOperation = 'source-over';
    c.fillStyle = '#000'; c.fillRect(0, 0, 256, 256);
    c.globalCompositeOperation = 'lighter';
    const lamp = (x: number, y: number, r: number, a: number) => {
      const px = (x - coast.x) * k, py = (y - coast.y) * ky, g = c.createRadialGradient(px, py, 0, px, py, r * k);
      g.addColorStop(0, `rgba(255,255,255,${a})`); g.addColorStop(0.45, `rgba(255,255,255,${a * 0.3})`); g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g; c.fillRect(0, 0, 256, 256);
    };
    for (const h of this.topo.harbours) { const e = this.topo.edges[h.edge]!; lamp(e.x + h.dx * 0.82, e.y + h.dy * 0.82, 0.95, 0.55); }
    for (const [id, b] of this.buildings) { const v = this.topo.corners[id]!; if (v.tiles.length < 3) lamp(v.x, v.y, b.city ? 1.5 : 1.05, b.city ? 0.75 : 0.5); }
    this.lampTexture.source.update();
  }
  private addGlints(x: number, y: number, seed: number): void {
    const rnd = stream(seed * 977 + 5);
    for (let i = 0; i < 4; i++) {
      const a = rnd() * 6.283, d = 0.36 + rnd() * 0.34;
      const s = this.sprite('spark', () => S.sparkSprite(PX));
      s.position.set(x + Math.cos(a) * d, y + Math.sin(a) * d);
      s.blendMode = 'add'; s.alpha = 0;
      this.layer.fx.addChild(s);
      this.sparks.push({ s, phase: rnd() * 9, rate: 0.5 + rnd() * 0.5 });
    }
  }
  private roadAngle(edge: number): number {
    const e = this.topo.edges[edge]!, a = this.topo.corners[e.a]!, b = this.topo.corners[e.b]!;
    let r = Math.atan2(b.y - a.y, b.x - a.x);
    if (r > Math.PI / 2 + 0.01) r -= Math.PI; if (r <= -Math.PI / 2 + 0.01) r += Math.PI;
    return Math.round((r * 180) / Math.PI) * (Math.PI / 180);
  }
  private pieceSprite(piece: 'road' | 'settlement' | 'city' | 'robber', at: number, colour: number): Sprite {
    if (piece === 'robber') return this.sprite('robber', () => S.robberSprite(PX_ROBBER), PX_ROBBER);
    if (piece === 'road') { const a = this.roadAngle(at); return this.sprite(`road${colour}/${a.toFixed(2)}`, () => S.roadSprite(colour, a, PX)); }
    return this.sprite(piece + colour, () => (piece === 'city' ? S.citySprite : S.settlementSprite)(colour, PX));
  }
  private place(kind: TargetKind, id: number): { x: number; y: number } {
    return kind === 'corner' ? this.topo.corners[id]! : kind === 'edge' ? this.topo.edges[id]! : this.topo.tiles[id]!;
  }
  private robberAt(tile: number): { x: number; y: number } { const t = this.topo.tiles[tile]!; return { x: t.x + 0.4, y: t.y - 0.12 }; }

  private addRoad(edge: number, p: number): Sprite {
    const s = this.pieceSprite('road', edge, this.colours[p]!);
    const e = this.topo.edges[edge]!;
    s.position.set(e.x, e.y);
    this.layer.roads.addChild(s);
    this.roads.set(edge, s);
    return s;
  }
  private addBuilding(corner: number, p: number, city: boolean): Sprite {
    this.dropBuilding(corner);
    const v = this.topo.corners[corner]!;
    const sprite = this.pieceSprite(city ? 'city' : 'settlement', corner, this.colours[p]!);
    sprite.position.set(v.x, v.y); sprite.zIndex = v.y;
    const glow = this.sprite('glow', () => S.glowSprite(120), 120);
    glow.position.set(v.x, v.y + 0.08); glow.blendMode = 'add'; glow.scale.set((city ? 1.5 : 1) / 120); glow.zIndex = v.y - 0.01;
    this.layer.pieces.addChild(glow); this.layer.pieces.addChild(sprite);
    this.buildings.set(corner, { sprite, glow, city, p });
    return sprite;
  }
  private dropBuilding(corner: number): void {
    const old = this.buildings.get(corner);
    if (!old) return;
    old.sprite.destroy(); old.glow.destroy();
    this.buildings.delete(corner);
  }

  /** Makes the board match a position without animating. */
  sync(pub: PublicState): void {
    pub.roads.forEach((p, e) => { if (p >= 0 && !this.roads.has(e)) this.addRoad(e, p); else if (p < 0 && this.roads.has(e)) { this.roads.get(e)!.destroy(); this.roads.delete(e); } });
    pub.buildings.forEach((b, c) => {
      const have = this.buildings.get(c);
      if (b && (!have || have.city !== b.city || have.p !== b.p)) this.addBuilding(c, b.p, b.city);
      else if (!b && have) this.dropBuilding(c);
    });
    const t = this.topo.tiles[pub.robber]!, r = this.robberAt(pub.robber);
    this.robber.position.set(r.x, r.y); this.robber.alpha = 1;
    this.dim.position.set(t.x, t.y); this.dim.alpha = 1;
    for (const [id, s] of this.tokens) s.alpha = id === pub.robber ? 0.55 : 1;
    this.paintLamps();
  }

  // ------------------------------------------------------------ animation
  async animate(ev: GameEvent): Promise<void> {
    if (ev.e === 'built') {
      const s = ev.what === 'road' ? this.addRoad(ev.at, ev.p) : this.addBuilding(ev.at, ev.p, ev.what === 'city');
      const { x, y } = s.position, k = s.scale.x;
      await this.motion.run(420, (v) => { s.position.set(x, y - (1 - v) * 0.55); s.scale.set(k * (1 + (1 - v) * 0.45)); s.alpha = Math.min(1, v * 3); }, ease.drop);
      this.dust(x, y + 0.06, ev.what === 'city' ? 12 : 7);
      this.paintLamps();
    } else if (ev.e === 'robber') {
      const from = this.robberAt(ev.from), to = this.robberAt(ev.tile), t = this.topo.tiles[ev.tile]!;
      const k = this.robber.scale.x;
      void this.motion.run(200, (v) => (this.dim.alpha = 1 - v));
      await this.motion.run(560, (v) => { const hop = Math.sin(v * Math.PI); this.robber.position.set(from.x + (to.x - from.x) * v, from.y + (to.y - from.y) * v - hop * 0.5); this.robber.scale.set(k * (1 + hop * 0.25)); }, ease.inOut);
      this.robber.scale.set(k);
      this.dust(to.x, to.y + 0.18, 6);
      this.dim.position.set(t.x, t.y);
      for (const [id, s] of this.tokens) s.alpha = id === ev.tile ? 0.55 : 1;
      await this.motion.run(220, (v) => (this.dim.alpha = v));
    }
  }
  /** Lifts the tiles that just paid out. */
  async pulse(tiles: number[]): Promise<void> {
    this.pulsing++;
    const items = tiles.map((id) => {
      const t = this.topo.tiles[id]!, s = this.sprite('hex', () => S.hexGlow(180), 180);
      s.position.set(t.x, t.y); s.blendMode = 'add';
      this.layer.marks.addChild(s);
      return { s, token: this.tokens.get(id) };
    });
    await this.motion.run(520, (v) => items.forEach(({ s, token }) => { const w = Math.sin(v * Math.PI); s.alpha = w; token?.scale.set((this.tokenScale * (1 + w * 0.22)) / PX); }), (t) => t);
    items.forEach(({ s, token }) => { s.destroy(); token?.scale.set(this.tokenScale / PX); });
    this.pulsing--;
  }
  private dust(x: number, y: number, n: number): void {
    if (this.motion.still) return;
    for (let i = 0; i < n; i++) {
      const s = this.sprite('puff', () => S.puffSprite(120), 120);
      const a = (i / n) * 6.283 + Math.random(), d = 0.2 + Math.random() * 0.18, k = (0.35 + Math.random() * 0.4) / 120;
      this.layer.fx.addChild(s);
      void this.motion.run(480, (v) => { s.position.set(x + Math.cos(a) * d * v, y + Math.sin(a) * d * v * 0.8 - v * 0.05); s.scale.set(k * (0.5 + v)); s.alpha = (1 - v) * 0.8; }).then(() => s.destroy());
    }
  }
  private frame(ms: number): void {
    this.clock += ms / 1000;
    this.motion.tick(ms);
    if (!this.motion.still) this.water.resources.sea.uniforms.uTime = this.clock;
    for (const { s, phase, rate } of this.sparks) { const w = Math.sin(this.clock * rate + phase); s.alpha = this.motion.still ? 0 : Math.max(0, w * 6 - 5) * 0.5; s.rotation = this.clock * 0.2; }
    for (const [id, b] of this.buildings) b.glow.alpha = this.motion.still ? 0.2 : 0.2 + 0.05 * Math.sin(this.clock * 3.1 + id) * Math.sin(this.clock * 1.7 + id * 2.3);
    const beat = this.motion.still ? 1 : 0.86 + 0.14 * Math.sin(this.clock * 4);
    for (const m of this.marks) m.sprite.alpha = m.id === this.hovered ? 1 : beat * (this.hovered === null ? 1 : 0.7);
    // Trade sharpness for speed when a device can't keep up.
    this.slow = ms > 30 ? this.slow + 1 : Math.max(0, this.slow - 0.5);
    if (this.slow > 90 && this.app.renderer.resolution > 1) {
      this.slow = -200;
      this.app.renderer.resize(this.host.clientWidth, this.host.clientHeight, Math.max(1, this.app.renderer.resolution - 0.5));
    }
  }

  // ------------------------------------------------------------ choosing spots
  setTargets(t: Targets | null): void {
    if (JSON.stringify(t) === JSON.stringify(this.targets)) return;
    this.targets = t;
    this.marks.forEach((m) => m.sprite.destroy());
    this.marks = [];
    this.preview(null);
    if (!t) return;
    for (const id of t.ids) {
      const at = this.place(t.kind, id);
      let s: Sprite;
      if (t.kind === 'tile') s = this.sprite('hex', () => S.hexGlow(180), 180);
      else if (t.kind === 'edge') { s = this.sprite('bar', () => S.barSprite(PX)); s.rotation = this.roadAngle(id); s.scale.set(0.8 / PX); }
      else { s = this.sprite('ring', () => S.ringSprite(PX)); if (t.piece === 'city') s.scale.set(1.7 / PX); }
      s.position.set(at.x, at.y);
      this.layer.marks.addChild(s);
      this.marks.push({ sprite: s, id });
    }
  }
  /** Shows a translucent piece where it would go. */
  preview(id: number | null): void {
    if (id === this.hovered) return;
    this.hovered = id;
    this.ghost?.destroy(); this.ghost = null;
    this.app.canvas.style.cursor = id === null ? '' : 'pointer';
    if (id === null || !this.targets) return;
    const at = this.targets.kind === 'tile' ? this.robberAt(id) : this.place(this.targets.kind, id);
    this.ghost = this.pieceSprite(this.targets.piece, id, this.targets.colour);
    this.ghost.position.set(at.x, at.y); this.ghost.alpha = 0.78;
    this.layer.fx.addChild(this.ghost);
  }
  /** Pieces waiting in the building window. */
  setQueued(list: Queued[], colour: number): void {
    this.queued.forEach((s) => s.destroy());
    this.queued = list.map((q) => {
      const at = this.place(q.t === 'road' ? 'edge' : 'corner', q.at), s = this.pieceSprite(q.t, q.at, colour);
      s.position.set(at.x, at.y); s.alpha = 0.6;
      this.layer.fx.addChild(s);
      return s;
    });
  }
  private hit(x: number, y: number, touch: boolean): number | null {
    if (!this.targets) return null;
    const w = this.toWorld(x, y);
    let best: number | null = null, near = this.targets.kind === 'tile' ? 0.86 : Math.max(0.3, (touch ? 30 : 16) / this.camera.zoom);
    for (const id of this.targets.ids) {
      const p = this.place(this.targets.kind, id), d = Math.hypot(p.x - w.x, p.y - w.y);
      if (d < near) { near = d; best = id; }
    }
    return best;
  }

  // ------------------------------------------------------------ camera
  private toWorld(x: number, y: number) {
    const r = this.host.getBoundingClientRect();
    return { x: (x - r.left - this.world.position.x) / this.camera.zoom, y: (y - r.top - this.world.position.y) / this.camera.zoom };
  }
  /** Position on the page of a corner, edge or tile. */
  screenOf(kind: TargetKind, id: number): { x: number; y: number } {
    const p = this.place(kind, id), r = this.host.getBoundingClientRect();
    return { x: r.left + this.world.position.x + p.x * this.camera.zoom, y: r.top + this.world.position.y + p.y * this.camera.zoom };
  }
  setInsets(i: Insets): void {
    if (JSON.stringify(i) === JSON.stringify(this.insets)) return;
    this.insets = i;
    if (this.fitted) this.fit();
  }
  private fitZoom(): number {
    const i = this.insets, b = this.art.bounds;
    const w = Math.max(80, this.host.clientWidth - i.left - i.right), h = Math.max(80, this.host.clientHeight - i.top - i.bottom);
    return Math.min(w / (b.w + 0.5), h / (b.h + 0.4));
  }
  fit(): void {
    const b = this.art.bounds, i = this.insets;
    this.camera.zoom = this.fitZoom();
    this.camera.x = b.x + b.w / 2 - (i.left - i.right) / 2 / this.camera.zoom;
    this.camera.y = b.y + b.h / 2 - (i.top - i.bottom) / 2 / this.camera.zoom;
    this.fitted = true;
    this.applyCamera();
  }
  private applyCamera(): void {
    const c = this.camera, b = this.art.bounds;
    c.x = Math.min(b.x + b.w + 1, Math.max(b.x - 1, c.x)); c.y = Math.min(b.y + b.h + 1, Math.max(b.y - 1, c.y));
    this.world.scale.set(c.zoom);
    // Numbers stay readable on a phone: tokens grow as the island shrinks.
    this.tokenScale = Math.min(1.45, Math.max(1, 31 / (0.45 * c.zoom)));
    if (!this.pulsing) for (const t of this.tokens.values()) t.scale.set(this.tokenScale / PX);
    this.world.position.set(this.host.clientWidth / 2 - c.x * c.zoom, this.host.clientHeight / 2 - c.y * c.zoom);
    this.onCamera();
  }
  zoomBy(k: number, x = this.host.clientWidth / 2, y = this.host.clientHeight / 2): void {
    const before = this.toWorld(x, y), min = this.fitZoom() * 0.75;
    this.camera.zoom = Math.min(min * 6, Math.max(min, this.camera.zoom * k));
    this.applyCamera();
    const after = this.toWorld(x, y);
    this.camera.x += before.x - after.x; this.camera.y += before.y - after.y;
    this.fitted = false;
    this.applyCamera();
  }
  private resize(): void {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    if (!w || !h) return;
    this.app.renderer.resize(w, h);
    if (this.fitted) this.fit(); else this.applyCamera();
  }
  private listen(): void {
    const cv = this.app.canvas;
    const on = <K extends keyof HTMLElementEventMap>(type: K, f: (e: HTMLElementEventMap[K]) => void) => { cv.addEventListener(type, f, { passive: false }); this.off.push(() => cv.removeEventListener(type, f)); };
    const spread = () => { const [a, b] = [...this.pointers.values()]; return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0; };
    on('pointerdown', (e) => {
      cv.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.drag = { x: e.clientX, y: e.clientY, moved: this.pointers.size > 1, pinch: spread() };
    });
    on('pointermove', (e) => {
      const p = this.pointers.get(e.pointerId);
      if (!p || !this.drag) { if (e.pointerType === 'mouse') this.preview(this.hit(e.clientX, e.clientY, false)); return; }
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()], s = spread();
        if (this.drag.pinch) this.zoomBy(s / this.drag.pinch, (a!.x + b!.x) / 2, (a!.y + b!.y) / 2);
        this.drag.pinch = s;
      }
      if (Math.hypot(e.clientX - this.drag.x, e.clientY - this.drag.y) > (e.pointerType === 'mouse' ? 5 : 10)) this.drag.moved = true;
      if (this.drag.moved) {
        this.camera.x -= dx / this.camera.zoom / this.pointers.size; this.camera.y -= dy / this.camera.zoom / this.pointers.size;
        this.fitted = false;
        this.applyCamera();
      }
    });
    const end = (e: PointerEvent) => {
      this.pointers.delete(e.pointerId);
      const tap = this.drag && !this.drag.moved && e.type === 'pointerup';
      if (!this.pointers.size) this.drag = null;
      if (!tap) return;
      const touch = e.pointerType !== 'mouse', id = this.hit(e.clientX, e.clientY, touch);
      if (touch) this.preview(id);
      if (id !== null) this.onPick(id, !touch);
      else if (touch) this.onPick(-1, false);
    };
    on('pointerup', end); on('pointercancel', end);
    on('pointerleave', (e) => { if (e.pointerType === 'mouse') this.preview(null); });
    on('wheel', (e) => { e.preventDefault(); this.zoomBy(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0014)), e.clientX, e.clientY); });
    on('dblclick', () => { if (!this.targets) this.fit(); });
  }
  destroy(): void {
    this.motion.flush();
    this.observer.disconnect();
    this.off.forEach((f) => f());
    this.app.destroy(true, { children: true, texture: true, textureSource: true });
    this.art.ground.forEach((g) => g.image.close());
    this.art.shore.close();
  }
}
