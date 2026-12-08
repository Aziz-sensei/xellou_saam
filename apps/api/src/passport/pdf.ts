/**
 * Petit générateur PDF (A4, Helvetica, encodage WinAnsi) pour le passeport d'une bête — sans dépendance
 * ajoutée. Il sait écrire du texte (avec retour à la ligne), des rectangles, des traits et une photo JPEG.
 * Le code QR est dessiné en carrés (matrice calculée par le paquet « qrcode », déjà présent).
 */

export type Rgb = readonly [number, number, number];
export const hex = (h: string): Rgb => {
  const n = parseInt(h.replace('#', ''), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

export const A4 = { width: 595.28, height: 841.89 } as const;

// Largeurs Helvetica (1/1000 em) des caractères 32 à 126 (métriques standard Adobe).
const W = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556,
  556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722,
  778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556,
  278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260,
  334, 584,
];

/** Caractères Unicode hors Latin‑1 que WinAnsi sait afficher. */
const WIN_ANSI: Record<string, number> = {
  '€': 0x80, '‚': 0x82, '„': 0x84, '…': 0x85, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95,
  '–': 0x96, '—': 0x97, 'œ': 0x9c, 'Œ': 0x8c, 'Ÿ': 0x9f,
};
/** Équivalents simples pour le reste (tiret insécable, espace fine, flèche…). */
const FALLBACK: Record<string, string> = { '‑': '-', '‐': '-', ' ': ' ', ' ': ' ', '→': '>', '·': '·' };

/** Texte → octets WinAnsi (un octet par caractère) ; un caractère inconnu devient « ? ». */
export function winAnsi(text: string): number[] {
  const out: number[] = [];
  for (const raw of text.normalize('NFC')) {
    const ch = FALLBACK[raw] ?? raw;
    if (ch.length > 1) {
      out.push(...winAnsi(ch));
      continue;
    }
    const c = ch.codePointAt(0)!;
    if (WIN_ANSI[ch] !== undefined) out.push(WIN_ANSI[ch]);
    else if ((c >= 0x20 && c < 0x7f) || (c >= 0xa0 && c <= 0xff)) out.push(c);
    else if (c === 0x09) out.push(0x20);
    else out.push(0x3f);
  }
  return out;
}

/** Largeur d'un texte en points (accents comptés comme la lettre de base, gras ≈ +5 %). */
export function textWidth(text: string, size: number, bold = false): number {
  let w = 0;
  for (const b of winAnsi(text)) {
    if (b >= 32 && b <= 126) w += W[b - 32]!;
    else if (b >= 0xc0) {
      const base = String.fromCharCode(b).normalize('NFD')[0]!.charCodeAt(0);
      w += base >= 32 && base <= 126 ? W[base - 32]! : 556;
    } else w += 556;
  }
  return (w / 1000) * size * (bold ? 1.05 : 1);
}

/** Découpe un texte en lignes qui tiennent dans `max` points. */
export function wrap(text: string, size: number, max: number, bold = false): string[] {
  const lines: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (textWidth(next, size, bold) <= max || !line) line = next;
      else {
        lines.push(line);
        line = word;
      }
    }
    lines.push(line);
  }
  return lines;
}

const escape = (bytes: number[]) =>
  bytes.map((b) => (b === 0x28 || b === 0x29 || b === 0x5c ? `\\${String.fromCharCode(b)}` : b < 0x20 || b > 0x7e ? `\\${b.toString(8).padStart(3, '0')}` : String.fromCharCode(b))).join('');

const n = (v: number) => (Math.round(v * 100) / 100).toString();

/** Dimensions et nombre de couleurs d'un JPEG (marqueur SOF) ; null si illisible ou CMJN. */
export function jpegInfo(buf: Buffer): { width: number; height: number; components: 1 | 3 } | null {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) return null;
    const marker = buf[i + 1]!;
    const len = buf.readUInt16BE(i + 2);
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      const height = buf.readUInt16BE(i + 5);
      const width = buf.readUInt16BE(i + 7);
      const comps = buf[i + 9];
      if (!width || !height || (comps !== 1 && comps !== 3)) return null;
      return { width, height, components: comps };
    }
    i += 2 + len;
  }
  return null;
}

interface Image {
  name: string;
  data: Buffer;
  width: number;
  height: number;
  components: 1 | 3;
}

export class PdfDoc {
  private pages: string[][] = [];
  private images: Image[] = [];

  constructor(private readonly info: { title: string; author: string }) {
    this.addPage();
  }

  get pageCount() {
    return this.pages.length;
  }

  addPage() {
    this.pages.push([]);
  }

  private get ops() {
    return this.pages[this.pages.length - 1]!;
  }

  /** Texte posé sur sa ligne de base (y depuis le bas de la page, en points). */
  text(x: number, y: number, str: string, o: { size?: number; bold?: boolean; color?: Rgb; align?: 'left' | 'right' | 'center' } = {}) {
    const size = o.size ?? 10;
    const w = o.align && o.align !== 'left' ? textWidth(str, size, o.bold) : 0;
    const left = o.align === 'right' ? x - w : o.align === 'center' ? x - w / 2 : x;
    const [r, g, b] = o.color ?? [0, 0, 0];
    this.ops.push(
      `BT /${o.bold ? 'F2' : 'F1'} ${n(size)} Tf ${n(r)} ${n(g)} ${n(b)} rg ${n(left)} ${n(y)} Td (${escape(winAnsi(str))}) Tj ET`,
    );
  }

  rect(x: number, y: number, w: number, h: number, fill: Rgb) {
    this.ops.push(`${n(fill[0])} ${n(fill[1])} ${n(fill[2])} rg ${n(x)} ${n(y)} ${n(w)} ${n(h)} re f`);
  }

  /** Plusieurs carrés de même couleur d'un coup (code QR). */
  squares(cells: { x: number; y: number }[], size: number, fill: Rgb) {
    if (!cells.length) return;
    this.ops.push(`${n(fill[0])} ${n(fill[1])} ${n(fill[2])} rg ${cells.map((c) => `${n(c.x)} ${n(c.y)} ${n(size)} ${n(size)} re`).join(' ')} f`);
  }

  line(x1: number, y1: number, x2: number, y2: number, color: Rgb, width = 0.75) {
    this.ops.push(`${n(color[0])} ${n(color[1])} ${n(color[2])} RG ${n(width)} w ${n(x1)} ${n(y1)} m ${n(x2)} ${n(y2)} l S`);
  }

  /** Photo JPEG dans la boîte (x, y, w, h), recadrée au centre ; false si le fichier n'est pas un JPEG lisible. */
  jpeg(data: Buffer, x: number, y: number, w: number, h: number): boolean {
    const info = jpegInfo(data);
    if (!info) return false;
    const name = `Im${this.images.length + 1}`;
    this.images.push({ name, data, ...info });
    const scale = Math.max(w / info.width, h / info.height);
    const dw = info.width * scale;
    const dh = info.height * scale;
    this.ops.push(
      `q ${n(x)} ${n(y)} ${n(w)} ${n(h)} re W n ${n(dw)} 0 0 ${n(dh)} ${n(x + (w - dw) / 2)} ${n(y + (h - dh) / 2)} cm /${name} Do Q`,
    );
    return true;
  }

  /** Assemble le fichier PDF 1.4. */
  toBuffer(createdAt = new Date()): Buffer {
    const objects: (Buffer | string)[] = [];
    const add = (o: Buffer | string) => objects.push(o) as number; // numéro d'objet = index + 1
    const catalog = add('');
    const pagesObj = add('');
    const f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    const f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    const imageRefs = this.images.map((im) => {
      const head = `<< /Type /XObject /Subtype /Image /Width ${im.width} /Height ${im.height} /ColorSpace /${im.components === 1 ? 'DeviceGray' : 'DeviceRGB'} /BitsPerComponent 8 /Filter /DCTDecode /Length ${im.data.length} >>\nstream\n`;
      return { name: im.name, ref: add(Buffer.concat([Buffer.from(head, 'latin1'), im.data, Buffer.from('\nendstream', 'latin1')])) };
    });
    const xobjects = imageRefs.length ? ` /XObject << ${imageRefs.map((i) => `/${i.name} ${i.ref} 0 R`).join(' ')} >>` : '';
    const pageRefs: number[] = [];
    for (const ops of this.pages) {
      const body = Buffer.from(ops.join('\n'), 'latin1');
      const content = add(Buffer.concat([Buffer.from(`<< /Length ${body.length} >>\nstream\n`, 'latin1'), body, Buffer.from('\nendstream', 'latin1')]));
      pageRefs.push(
        add(
          `<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 ${A4.width} ${A4.height}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >>${xobjects} >> /Contents ${content} 0 R >>`,
        ),
      );
    }
    objects[catalog - 1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R >>`;
    objects[pagesObj - 1] = `<< /Type /Pages /Kids [${pageRefs.map((p) => `${p} 0 R`).join(' ')}] /Count ${pageRefs.length} >>`;
    const d = createdAt.toISOString().replace(/[-:T]/g, '').slice(0, 14);
    const str = (s: string) => `(${escape(winAnsi(s))})`;
    const info = add(`<< /Title ${str(this.info.title)} /Author ${str(this.info.author)} /Producer (Xellou Sam) /CreationDate (D:${d}Z) >>`);

    const chunks: Buffer[] = [Buffer.from('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n', 'latin1')];
    let offset = chunks[0]!.length;
    const offsets: number[] = [];
    objects.forEach((o, i) => {
      offsets.push(offset);
      const buf = Buffer.concat([
        Buffer.from(`${i + 1} 0 obj\n`, 'latin1'),
        typeof o === 'string' ? Buffer.from(o, 'latin1') : o,
        Buffer.from('\nendobj\n', 'latin1'),
      ]);
      chunks.push(buf);
      offset += buf.length;
    });
    const xref = [
      `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`,
      ...offsets.map((o) => `${o.toString().padStart(10, '0')} 00000 n \n`),
      `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${offset}\n%%EOF\n`,
    ].join('');
    chunks.push(Buffer.from(xref, 'latin1'));
    return Buffer.concat(chunks);
  }
}
