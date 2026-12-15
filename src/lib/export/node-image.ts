// A picture of what is on screen: one page element (a map, a list) drawn into a PNG with a title block above it and a
// source line under it, so the file stands on its own in a deck or a message. Browser-only; the drawing library is loaded
// on the first export. The picture is taken in the theme the reader is looking at, at twice the screen's size.
// Elements marked `data-export-skip` (controls laid over a map, hover cards) are left out.

export interface ImageFrame {
  title: string;
  subtitle?: string;
  /** source and date line under the picture */
  footer?: string;
}

/** A canvas the page draws itself (a map): where it sits, and a copy of it that can be saved. Drawn over the element's picture. */
export interface CanvasLayer { el: HTMLElement; canvas: HTMLCanvasElement }

const PAD = 24;
const SCALE = 2;
/** shown in place of an image another site would not let us read (a logo looked up by domain) */
const BLANK = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
const skipped = (n: Node) => !(n instanceof Element && (n.hasAttribute("data-export-skip") || n.hasAttribute("data-supply-tip")));

/** Words wrapped to `width` with the context's current font. */
export function wrapLines(measure: (s: string) => number, text: string, width: number): string[] {
  const out: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (line && measure(next) > width) { out.push(line); line = word; } else line = next;
  }
  if (line) out.push(line);
  return out;
}

/** File name for a picture: lower-case words joined by hyphens, with the day. */
export function imageName(parts: string[], day: string): string {
  const slug = parts.join(" ").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return `${slug || "picture"}-${day}.png`;
}

export async function nodeToPng(node: HTMLElement, frame: ImageFrame, layers: CanvasLayer[] = []): Promise<Blob> {
  const { toCanvas } = await import("html-to-image");
  const body = getComputedStyle(document.body);
  const background = body.backgroundColor && body.backgroundColor !== "rgba(0, 0, 0, 0)" ? body.backgroundColor : "#ffffff";
  const ink = body.color || "#1a1a1a";
  const family = body.fontFamily || "Helvetica, Arial, sans-serif";
  /* where each layer sits inside the element, measured before anything is cloned */
  const origin = node.getBoundingClientRect();
  const placed = layers.map((l) => { const r = l.el.getBoundingClientRect(); return { canvas: l.canvas, x: r.left - origin.left, y: r.top - origin.top, w: r.width, h: r.height }; });
  /* the page's own canvases are left out of the clone when a copy of them is supplied: the copy is drawn in their place */
  const filter = layers.length ? (n: Node) => skipped(n) && !(n instanceof HTMLCanvasElement) : skipped;
  const shot = await toCanvas(node, { pixelRatio: SCALE, backgroundColor: background, filter, imagePlaceholder: BLANK });
  const w = shot.width / SCALE, h = shot.height / SCALE;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");
  const font = (px: number, weight = 400) => `${weight} ${px}px ${family}`;
  const inner = w;
  ctx.font = font(18, 600);
  const title = wrapLines((s) => ctx.measureText(s).width, frame.title, inner);
  ctx.font = font(12);
  const sub = frame.subtitle ? wrapLines((s) => ctx.measureText(s).width, frame.subtitle, inner) : [];
  ctx.font = font(10.5);
  const foot = frame.footer ? wrapLines((s) => ctx.measureText(s).width, frame.footer, inner) : [];
  const headH = title.length * 24 + sub.length * 17 + 12;
  const footH = foot.length ? 12 + foot.length * 15 : 0;
  canvas.width = Math.round((w + 2 * PAD) * SCALE);
  canvas.height = Math.round((PAD + headH + h + footH + PAD) * SCALE);
  /* resizing a canvas resets its state */
  ctx.scale(SCALE, SCALE);
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, w + 2 * PAD, PAD + headH + h + footH + PAD);
  ctx.textBaseline = "alphabetic";
  let y = PAD;
  ctx.fillStyle = ink;
  ctx.font = font(18, 600);
  for (const l of title) { y += 24; ctx.fillText(l, PAD, y - 6); }
  ctx.globalAlpha = 0.68;
  ctx.font = font(12);
  for (const l of sub) { y += 17; ctx.fillText(l, PAD, y - 4); }
  ctx.globalAlpha = 1;
  y += 12;
  ctx.drawImage(shot, PAD, y, w, h);
  for (const l of placed) ctx.drawImage(l.canvas, PAD + l.x, y + l.y, l.w, l.h);
  y += h + (foot.length ? 12 : 0);
  ctx.globalAlpha = 0.62;
  ctx.font = font(10.5);
  for (const l of foot) { y += 15; ctx.fillText(l, PAD, y - 4); }
  ctx.globalAlpha = 1;
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
  if (!blob) throw new Error("PNG encoding failed");
  return blob;
}
