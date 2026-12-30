/**
 * A tiny WebGL2 stand-in for the part of the PixiJS v8 API that src/board uses.
 * It exists only so the board can be run and screenshotted without the npm registry.
 */
class Pt { x = 0; y = 0; constructor(x = 0, y = 0) { this.x = x; this.y = y; } set(x: number, y = x) { this.x = x; this.y = y; return this; } }
export class TextureSource {
  resource: any; version = 0; autoGenerateMipmaps = false; gl: WebGLTexture | null = null; seen = -1; width: number; height: number;
  constructor(r: any) { this.resource = r; this.width = r.width; this.height = r.height; }
  update() { this.version++; }
}
export class Texture {
  source: TextureSource;
  constructor(o: { source: TextureSource }) { this.source = o.source; }
  static from(r: any) { return new Texture({ source: new TextureSource(r) }); }
  static WHITE = Texture.from(Object.assign(document.createElement('canvas'), { width: 1, height: 1 }));
  get width() { return this.source.width; } get height() { return this.source.height; }
  destroy(_all?: boolean) {}
}
export class Container {
  position = new Pt(); scale = new Pt(1, 1); pivot = new Pt(); rotation = 0; alpha = 1; visible = true; zIndex = 0; sortableChildren = false; label = '';
  children: Container[] = []; parent: Container | null = null; destroyed = false; eventMode = 'passive';
  get x() { return this.position.x; } set x(v) { this.position.x = v; } get y() { return this.position.y; } set y(v) { this.position.y = v; }
  addChild<T extends Container>(...c: T[]): T { for (const k of c) { k.parent?.removeChild(k); k.parent = this; this.children.push(k); } return c[0]!; }
  removeChild(...c: Container[]) { for (const k of c) { const i = this.children.indexOf(k); if (i >= 0) this.children.splice(i, 1); k.parent = null; } }
  removeChildren() { const c = this.children.slice(); this.children = []; return c; }
  destroy(_o?: any) { this.parent?.removeChild(this); this.destroyed = true; for (const c of this.children.slice()) c.destroy(_o); }
}
export class Sprite extends Container {
  texture: Texture; anchor = new Pt(); tint = 0xffffff; blendMode = 'normal';
  constructor(t: Texture | { texture: Texture }) { super(); this.texture = t instanceof Texture ? t : t.texture; }
}
export class MeshGeometry { positions: Float32Array; uvs: Float32Array; indices: Uint32Array; constructor(o: any) { this.positions = o.positions; this.uvs = o.uvs; this.indices = o.indices; } }
export class Shader {
  gl: any; resources: any = {}; program: any;
  static from(o: any) { const s = new Shader(); s.gl = o.gl; for (const [k, v] of Object.entries<any>(o.resources)) s.resources[k] = v instanceof TextureSource ? v : { uniforms: Object.fromEntries(Object.entries<any>(v).map(([n, d]) => [n, d.value])) }; return s; }
}
export class Mesh extends Container { geometry: MeshGeometry; shader: Shader; constructor(o: any) { super(); this.geometry = o.geometry; this.shader = o.shader; } }
export class Ticker {
  deltaMS = 16; FPS = 60; cbs = new Set<(t: Ticker) => void>(); last = 0;
  add(f: (t: Ticker) => void) { this.cbs.add(f); return this; } remove(f: (t: Ticker) => void) { this.cbs.delete(f); return this; }
}
type M = [number, number, number, number, number, number];
const mul = (p: M, c: Container): M => {
  const ca = Math.cos(c.rotation), sa = Math.sin(c.rotation), a = ca * c.scale.x, b = sa * c.scale.x, d = -sa * c.scale.y, e = ca * c.scale.y;
  const tx = c.position.x - (c.pivot.x * a + c.pivot.y * d), ty = c.position.y - (c.pivot.x * b + c.pivot.y * e);
  return [p[0] * a + p[2] * b, p[1] * a + p[3] * b, p[0] * d + p[2] * e, p[1] * d + p[3] * e, p[0] * tx + p[2] * ty + p[4], p[1] * tx + p[3] * ty + p[5]];
};
export class Application {
  stage = new Container(); ticker = new Ticker(); canvas!: HTMLCanvasElement; raf = 0;
  renderer!: { resolution: number; width: number; height: number; resize: (w: number, h: number, r?: number) => void };
  gl!: WebGL2RenderingContext; prog!: WebGLProgram; loc: any = {}; bg = [0, 0, 0];
  async init(o: any) {
    const cv = (this.canvas = document.createElement('canvas'));
    const gl = (this.gl = cv.getContext('webgl2', { antialias: o.antialias, preserveDrawingBuffer: true })!);
    const n = Number(o.background ?? 0); this.bg = [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
    const self = this;
    this.renderer = { resolution: o.resolution ?? 1, width: 0, height: 0, resize(w, h, r) { if (r) this.resolution = r; this.width = w; this.height = h; cv.width = Math.round(w * this.resolution); cv.height = Math.round(h * this.resolution); cv.style.width = w + 'px'; cv.style.height = h + 'px'; } };
    this.prog = link(gl, `#version 300 es
in vec2 p;uniform mat3 m;uniform vec4 q;out vec2 v;void main(){v=p;vec3 r=m*vec3(q.xy+p*q.zw,1.);gl_Position=vec4(r.xy,0.,1.);}`, `#version 300 es
precision highp float;in vec2 v;uniform sampler2D t;uniform vec4 c;out vec4 o;void main(){o=texture(t,v)*c;}`);
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    (this as any).quad = b;
    const loop = (now: number) => { this.raf = requestAnimationFrame(loop); const t = this.ticker; t.deltaMS = Math.min(100, now - (t.last || now)); t.FPS = 1000 / Math.max(1, t.deltaMS); t.last = now; for (const f of [...t.cbs]) f(t); self.render(); };
    this.raf = requestAnimationFrame(loop);
  }
  tex(s: TextureSource) {
    const gl = this.gl;
    if (!s.gl) { s.gl = gl.createTexture(); }
    gl.bindTexture(gl.TEXTURE_2D, s.gl);
    if (s.seen !== s.version) {
      s.seen = s.version; gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, !(s.resource instanceof ImageBitmap)); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, s.resource);
      if (s.autoGenerateMipmaps) gl.generateMipmap(gl.TEXTURE_2D);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, s.autoGenerateMipmaps ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, k, v);
    }
  }
  render() {
    const gl = this.gl, { width: W, height: H } = this.renderer;
    if (!W) return;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height); gl.clearColor(this.bg[0]!, this.bg[1]!, this.bg[2]!, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND);
    const proj = [2 / W, 0, 0, 0, -2 / H, 0, -1, 1, 1];
    const m3 = (m: M) => [m[0], m[1], 0, m[2], m[3], 0, m[4], m[5], 1];
    const pm = (m: M) => new Float32Array([m[0] * 2 / W, -m[1] * 2 / H, 0, m[2] * 2 / W, -m[3] * 2 / H, 0, m[4] * 2 / W - 1, 1 - m[5] * 2 / H, 1]);
    const walk = (c: Container, parent: M, al: number) => {
      if (!c.visible) return;
      const m = mul(parent, c), a = al * c.alpha;
      if (a <= 0) return;
      if (c instanceof Mesh) {
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); const s = c.shader; s.program ??= link(gl, s.gl.vertex, s.gl.fragment); gl.useProgram(s.program);
        const u = (n: string) => gl.getUniformLocation(s.program, n);
        gl.uniformMatrix3fv(u('uProjectionMatrix'), false, proj); gl.uniformMatrix3fv(u('uWorldTransformMatrix'), false, [1, 0, 0, 0, 1, 0, 0, 0, 1]); gl.uniformMatrix3fv(u('uTransformMatrix'), false, m3(m));
        let unit = 0;
        for (const [k, r] of Object.entries<any>(s.resources)) {
          if (r instanceof TextureSource) { gl.activeTexture(gl.TEXTURE0 + unit); this.tex(r); gl.uniform1i(u(k), unit++); }
          else for (const [n, v] of Object.entries<any>(r.uniforms)) { if (typeof v === 'number') gl.uniform1f(u(n), v); else if (v.length === 4) gl.uniform4fv(u(n), v); else gl.uniform2fv(u(n), v); }
        }
        gl.activeTexture(gl.TEXTURE0);
        const g = c.geometry as any; if (!g.b) { g.b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, g.b); const d = new Float32Array(g.positions.length * 2); for (let i = 0; i < g.positions.length / 2; i++) d.set([g.positions[i * 2], g.positions[i * 2 + 1], g.uvs[i * 2], g.uvs[i * 2 + 1]], i * 4); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW); g.i = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, g.i); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, g.indices, gl.STATIC_DRAW); }
        gl.bindBuffer(gl.ARRAY_BUFFER, g.b); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, g.i);
        const A = gl.getAttribLocation(s.program, 'aPosition'), B = gl.getAttribLocation(s.program, 'aUV');
        gl.enableVertexAttribArray(A); gl.vertexAttribPointer(A, 2, gl.FLOAT, false, 16, 0); gl.enableVertexAttribArray(B); gl.vertexAttribPointer(B, 2, gl.FLOAT, false, 16, 8);
        gl.drawElements(gl.TRIANGLES, g.indices.length, gl.UNSIGNED_INT, 0);
      } else if (c instanceof Sprite) {
        const P = this.prog; gl.useProgram(P); gl.bindBuffer(gl.ARRAY_BUFFER, (this as any).quad); const A = gl.getAttribLocation(P, 'p'); gl.enableVertexAttribArray(A); gl.vertexAttribPointer(A, 2, gl.FLOAT, false, 0, 0);
        this.tex(c.texture.source); const w = c.texture.width, h = c.texture.height;
        gl.uniformMatrix3fv(gl.getUniformLocation(P, 'm'), false, pm(m)); gl.uniform4f(gl.getUniformLocation(P, 'q'), -c.anchor.x * w, -c.anchor.y * h, w, h);
        const t = c.tint; gl.uniform4f(gl.getUniformLocation(P, 'c'), (t >> 16) / 255 * a, ((t >> 8) & 255) / 255 * a, (t & 255) / 255 * a, a);
        if (c.blendMode === 'add') gl.blendFunc(gl.ONE, gl.ONE); else gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      const kids = c.sortableChildren ? c.children.slice().sort((x, y) => x.zIndex - y.zIndex) : c.children;
      for (const k of kids) walk(k, m, a);
    };
    walk(this.stage, [1, 0, 0, 1, 0, 0], 1);
  }
  destroy(_a?: any, _b?: any) { cancelAnimationFrame(this.raf); this.canvas.remove(); this.gl.getExtension('WEBGL_lose_context')?.loseContext(); }
}
function link(gl: WebGL2RenderingContext, v: string, f: string) {
  const p = gl.createProgram()!;
  for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]] as const) { const h = gl.createShader(t)!; gl.shaderSource(h, s.trim()); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); }
  gl.linkProgram(p); return p;
}
