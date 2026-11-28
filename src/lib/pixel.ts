/*
 * Procedural pixel art for Fluv's own scenes (hero terminal, footer forest, vine frames). Everything is drawn by this code
 * at a low resolution with an ordered (Bayer 4x4) dither and shown scaled up with image-rendering: pixelated. No image from
 * the UI reference is used. Seeded random numbers keep the scenes identical on every load.
 */

export const BAYER4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

/** True when tone t (0..1) lights pixel (x, y) under the 4x4 ordered dither. */
export const dither = (t: number, x: number, y: number) => t > (BAYER4[y & 3][x & 3] + 0.5) / 16;

export function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 100000) / 100000;
  };
}

type RGB = [number, number, number];
export const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

/** A small RGBA buffer with helpers; `toCanvas` writes it out once. */
export class PixelBuf {
  data: Uint8ClampedArray;
  constructor(
    readonly w: number,
    readonly h: number,
  ) {
    this.data = new Uint8ClampedArray(w * h * 4);
  }
  set(x: number, y: number, c: RGB, a = 255) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 4;
    this.data[i] = c[0];
    this.data[i + 1] = c[1];
    this.data[i + 2] = c[2];
    this.data[i + 3] = a;
  }
  /** Ordered-dither between two colours: tone 0 = a, 1 = b. */
  tone(x: number, y: number, t: number, a: RGB, b: RGB) {
    this.set(x, y, dither(t, x, y) ? b : a);
  }
  toCanvas(c: HTMLCanvasElement) {
    c.width = this.w;
    c.height = this.h;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.putImageData(new ImageData(this.data as unknown as Uint8ClampedArray<ArrayBuffer>, this.w, this.h), 0, 0);
  }
}

/** A pine tree: stacked triangles, lit from the left (tone falls off to the right). */
export function pine(buf: PixelBuf, cx: number, base: number, height: number, dark: RGB, light: RGB, r: () => number, shade = 0.75) {
  const tiers = 4 + Math.floor(r() * 3);
  const trunk = Math.max(1, Math.round(height * 0.06));
  for (let y = 0; y < height; y++) {
    const yy = base - y;
    const k = y / height;
    // width shrinks to the tip; each tier flares a little at its bottom
    const tier = (k * tiers) % 1;
    const half = Math.max(0, (1 - k) * height * 0.34 * (0.72 + 0.28 * (1 - tier))) + (y < trunk * 2 ? 0 : 0);
    for (let dx = -Math.ceil(half); dx <= Math.ceil(half); dx++) {
      if (Math.abs(dx) > half) continue;
      const side = (dx / Math.max(1, half) + 1) / 2; // 0 left .. 1 right
      const t = Math.min(1, Math.max(0, shade * (1 - side) * (0.55 + 0.45 * tier) + (r() < 0.04 ? 0.25 : 0)));
      buf.tone(cx + dx, yy, t, dark, light);
    }
  }
  for (let y = 0; y < trunk * 2; y++) for (let dx = -trunk; dx <= trunk; dx++) buf.set(cx + dx, base + y, dark);
}

/** A soft cloud: overlapping circles, dithered brighter at the top. */
export function cloud(buf: PixelBuf, cx: number, cy: number, w: number, dark: RGB, light: RGB, r: () => number) {
  const blobs = Array.from({ length: 6 }, () => ({ x: cx + (r() - 0.5) * w, y: cy + (r() - 0.5) * w * 0.18, rad: w * (0.14 + r() * 0.16) }));
  for (let y = Math.floor(cy - w * 0.4); y < cy + w * 0.3; y++)
    for (let x = Math.floor(cx - w * 0.8); x < cx + w * 0.8; x++) {
      let inside = 0;
      for (const b of blobs) {
        const d = Math.hypot(x - b.x, (y - b.y) * 1.4) / b.rad;
        if (d < 1) inside = Math.max(inside, 1 - d);
      }
      if (inside <= 0) continue;
      const t = Math.min(1, 0.25 + inside * 1.3 - (y - (cy - w * 0.3)) / (w * 1.2));
      if (dither(t, x, y)) buf.set(x, y, light);
      else if (inside > 0.12) buf.set(x, y, dark);
    }
}

export type Rect = { x: number; y: number; w: number; h: number };

/**
 * Fluv's evidence terminal: a CRT monitor with a thick bezel, a magnifier badge on the chin and two stacked "report"
 * drawers below. Returns the screen rectangle (in buffer pixels) so HTML can sit exactly on it.
 */
export function terminal(buf: PixelBuf, x: number, y: number, w: number, h: number, palette: { black: RGB; dark: RGB; mid: RGB; light: RGB; accent: RGB }): Rect {
  const { black, dark, mid, light, accent } = palette;
  // body
  for (let yy = y; yy < y + h; yy++)
    for (let xx = x; xx < x + w; xx++) {
      const edge = Math.min(xx - x, x + w - 1 - xx, yy - y, y + h - 1 - yy);
      if (edge < 2) buf.set(xx, yy, black);
      else {
        const t = 0.82 - ((xx - x) / w) * 0.35 - ((yy - y) / h) * 0.25;
        buf.tone(xx, yy, t, mid, light);
      }
    }
  // bezel groove + screen
  const s: Rect = { x: x + Math.round(w * 0.09), y: y + Math.round(h * 0.1), w: Math.round(w * 0.82), h: Math.round(h * 0.68) };
  for (let yy = s.y - 3; yy < s.y + s.h + 3; yy++)
    for (let xx = s.x - 3; xx < s.x + s.w + 3; xx++) {
      const inScreen = xx >= s.x && xx < s.x + s.w && yy >= s.y && yy < s.y + s.h;
      if (inScreen) buf.set(xx, yy, black);
      else buf.tone(xx, yy, 0.3, black, dark);
    }
  // chin: vents + magnifier badge in the accent colour
  const chinY = s.y + s.h + 6;
  for (let i = 0; i < 9; i++) for (let yy = 0; yy < 2; yy++) buf.set(x + Math.round(w * 0.1) + i * 4, chinY + yy * 3, dark);
  const bx = x + w - Math.round(w * 0.16);
  const by = chinY + 2;
  for (let yy = -4; yy <= 4; yy++)
    for (let xx = -4; xx <= 4; xx++) {
      const d = Math.hypot(xx, yy);
      if (d <= 4.4) buf.set(bx + xx, by + yy, d >= 2.4 ? black : accent);
    }
  for (let k = 3; k <= 6; k++) {
    buf.set(bx + k, by + k, black);
    buf.set(bx + k + 1, by + k, black);
  }
  // neck + drawers
  const nx = x + Math.round(w * 0.38);
  const nw = Math.round(w * 0.24);
  for (let yy = y + h; yy < y + h + 5; yy++) for (let xx = nx; xx < nx + nw; xx++) buf.tone(xx, yy, 0.35, dark, mid);
  const dy = y + h + 5;
  for (let d = 0; d < 2; d++) {
    const top = dy + d * 10;
    for (let yy = top; yy < top + 10; yy++)
      for (let xx = x - 6; xx < x + w + 6; xx++) {
        const edge = Math.min(xx - (x - 6), x + w + 5 - xx, yy - top, top + 9 - yy);
        if (edge < 1) buf.set(xx, yy, black);
        else buf.tone(xx, yy, 0.62 - (xx - x) / (w * 3), mid, light);
      }
    for (let xx = x + w / 2 - 6; xx < x + w / 2 + 6; xx++) buf.set(Math.round(xx), top + 5, black);
  }
  return s;
}
