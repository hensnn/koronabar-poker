import type { SnapshotScene, SnapshotSeat } from './snapshot';

/**
 * Vykreslení snímku stolu do obrázku. Kreslí se na plátno (canvas) z popisu scény, ne z obrazovky: obrázek je proto vždy
 * celý a čitelný, i když má hráč stůl zmenšený nebo zakrytý oknem. Barvy a písma se berou z tokenů právě zvoleného motivu,
 * rozměry se odvozují od šířky obrázku (osobní nastavení).
 */
const SUIT: Record<string, { sym: string; red: boolean }> = { s: { sym: '♠', red: false }, h: { sym: '♥', red: true }, d: { sym: '♦', red: true }, c: { sym: '♣', red: false } };

/** Poměr výšky obrázku k šířce a podíl výšky, který zabírá hlavička s názvem. */
const SHAPE = { height: 0.74, header: 0.13 };

function tokens() {
  const css = getComputedStyle(document.documentElement);
  const color = (name: string) => css.getPropertyValue(`--tk-color-${name}`).trim();
  const font = (name: string) => css.getPropertyValue(`--tk-font-${name}`).trim() || getComputedStyle(document.body).fontFamily;
  return { color, body: font('body'), heading: font('heading'), mono: font('number') };
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/** Text zkrácený tak, aby se vešel do dané šířky (s výpustkou). */
function fit(g: CanvasRenderingContext2D, text: string, max: number): string {
  if (g.measureText(text).width <= max) return text;
  let s = text;
  while (s.length > 1 && g.measureText(`${s}…`).width > max) s = s.slice(0, -1);
  return `${s}…`;
}

export function drawSnapshot(scene: SnapshotScene, width: number): HTMLCanvasElement {
  const tk = tokens();
  const W = Math.round(width);
  const H = Math.round(W * SHAPE.height);
  const u = W / 100;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d')!;
  const text = (s: string, x: number, y: number, size: number, family: string, color: string, weight = 'normal', align: CanvasTextAlign = 'center') => {
    g.font = `${weight} ${Math.round(size)}px ${family}`;
    g.fillStyle = color;
    g.textAlign = align;
    g.textBaseline = 'middle';
    g.fillText(s, x, y);
  };

  // pozadí a hlavička
  g.fillStyle = tk.color('bg');
  g.fillRect(0, 0, W, H);
  const head = H * SHAPE.header;
  g.font = `bold ${Math.round(u * 2.8)}px ${tk.heading}`;
  text(fit(g, scene.title, W - u * 6), u * 3, head * 0.38, u * 2.8, tk.heading, tk.color('text'), 'bold', 'left');
  text(scene.subtitle, u * 3, head * 0.78, u * 1.7, tk.body, tk.color('textMuted'), 'normal', 'left');

  // stůl
  const area = { x: u * 4, y: head + u * 4, w: W - u * 8, h: H - head - u * 8 };
  const cx = area.x + area.w / 2;
  const cy = area.y + area.h / 2;
  g.beginPath();
  g.ellipse(cx, cy, area.w * 0.44, area.h * 0.4, 0, 0, Math.PI * 2);
  g.fillStyle = tk.color('felt');
  g.fill();
  g.lineWidth = u * 0.9;
  g.strokeStyle = tk.color('feltBorder');
  g.stroke();

  const cardW = u * 3.4;
  const cardH = cardW * 1.4;
  const card = (code: string | null, x: number, y: number, w = cardW, h = cardH) => {
    roundRect(g, x, y, w, h, w * 0.14);
    g.fillStyle = tk.color(code ? 'cardFace' : 'cardBack');
    g.fill();
    g.lineWidth = Math.max(1, u * 0.12);
    g.strokeStyle = tk.color('border');
    g.stroke();
    if (!code) return;
    const suit = SUIT[code[1] ?? ''];
    const ink = suit?.red ? tk.color('suitRed') : tk.color('cardInk');
    text(code[0] === 'T' ? '10' : (code[0] ?? ''), x + w / 2, y + h * 0.32, h * 0.42, tk.mono, ink, 'bold');
    text(suit?.sym ?? '?', x + w / 2, y + h * 0.72, h * 0.4, tk.body, ink);
  };

  // karty na stole a pot
  const bw = cardW * 1.25;
  const bh = bw * 1.4;
  const gap = u * 0.6;
  const bx = cx - (5 * bw + 4 * gap) / 2;
  const by = cy - bh * 0.75;
  for (let i = 0; i < 5; i++) {
    const code = scene.board[i];
    if (code) card(code, bx + i * (bw + gap), by, bw, bh);
    else {
      roundRect(g, bx + i * (bw + gap), by, bw, bh, bw * 0.14);
      g.setLineDash([u * 0.5, u * 0.5]);
      g.lineWidth = Math.max(1, u * 0.12);
      g.strokeStyle = tk.color('feltText');
      g.globalAlpha = 0.35;
      g.stroke();
      g.globalAlpha = 1;
      g.setLineDash([]);
    }
  }
  text(scene.pot, cx, by + bh + u * 2.4, u * 2.2, tk.body, tk.color('feltText'), 'bold');

  // hráči
  const seat = (s: SnapshotSeat) => {
    const x = area.x + (area.w * s.left) / 100;
    const y = area.y + (area.h * s.top) / 100;
    const dim = s.state === 'folded' || s.state === 'out';
    g.globalAlpha = dim ? 0.5 : 1;
    // karty nad jmenovkou
    if (s.cards.length > 0) {
      const total = s.cards.length * cardW + (s.cards.length - 1) * u * 0.4;
      s.cards.forEach((c, i) => card(c, x - total / 2 + i * (cardW + u * 0.4), y - cardH - u * 1.6));
    }
    // jmenovka se žetony
    const pw = u * 15;
    const ph = u * 5.2;
    roundRect(g, x - pw / 2, y - u * 1.2, pw, ph, u * 1);
    g.fillStyle = tk.color('surface');
    g.fill();
    g.lineWidth = s.acting || s.mine ? u * 0.45 : Math.max(1, u * 0.15);
    g.strokeStyle = s.acting ? tk.color('turnGlow') : s.mine ? tk.color('accent') : tk.color('border');
    g.stroke();
    g.font = `bold ${Math.round(u * 1.7)}px ${tk.body}`;
    text(fit(g, s.name, pw - u * 1.6), x, y + u * 0.3, u * 1.7, tk.body, tk.color('text'), 'bold');
    text(s.stack, x, y + u * 2.5, u * 1.6, tk.mono, tk.color('textMuted'));
    if (s.dealer) {
      g.beginPath();
      g.arc(x + pw / 2 + u * 1.4, y - u * 0.2, u * 1.2, 0, Math.PI * 2);
      g.fillStyle = tk.color('dealerButton');
      g.fill();
      text('D', x + pw / 2 + u * 1.4, y - u * 0.1, u * 1.5, tk.body, tk.color('bg'), 'bold');
    }
    g.globalAlpha = 1;
    // sázka (směrem ke středu stolu) a výhra
    const toward = (k: number) => ({ x: x + (cx - x) * k, y: y + (cy - y) * k });
    if (s.bet) {
      const p = toward(0.36);
      g.font = `bold ${Math.round(u * 1.6)}px ${tk.mono}`;
      const w = g.measureText(s.bet).width + u * 1.6;
      roundRect(g, p.x - w / 2, p.y - u * 1.3, w, u * 2.6, u * 1.3);
      g.fillStyle = tk.color('bg');
      g.globalAlpha = 0.8;
      g.fill();
      g.globalAlpha = 1;
      text(s.bet, p.x, p.y, u * 1.6, tk.mono, tk.color('feltText'), 'bold');
    }
    if (s.won) text(s.won, x, y + ph + u * 0.6, u * 1.8, tk.mono, tk.color('accent'), 'bold');
  };
  // vzdálenější sedadla napřed, moje (dole) nakonec, ať ho nic nepřekryje
  [...scene.seats].sort((a, b) => a.top - b.top).forEach(seat);
  return canvas;
}

export function snapshotBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('canvas'))), 'image/png'));
}
