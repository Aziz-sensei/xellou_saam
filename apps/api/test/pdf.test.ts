import { describe, expect, it } from 'vitest';
import { jpegInfo, PdfDoc, textWidth, winAnsi, wrap } from '../src/passport/pdf.js';

/** Lot 11 : petit générateur PDF du passeport (sans dépendance). */
describe('générateur PDF du passeport', () => {
  it('encode le français en WinAnsi (accents, apostrophe typographique, tiret insécable)', () => {
    expect(winAnsi('é')).toEqual([0xe9]);
    expect(winAnsi('’')).toEqual([0x92]);
    expect(winAnsi('œ')).toEqual([0x9c]);
    expect(winAnsi('J‑5')).toEqual([0x4a, 0x2d, 0x35]);
    expect(winAnsi('25\u202f200')).toEqual([0x32, 0x35, 0xa0, 0x32, 0x30, 0x30]);
    expect(winAnsi('漢')).toEqual([0x3f]);
  });

  it('mesure et coupe les lignes trop longues', () => {
    expect(textWidth('AAAA', 10)).toBeCloseTo(26.68, 1);
    const lines = wrap('un deux trois quatre cinq six sept huit neuf dix', 10, 60);
    expect(lines.length).toBeGreaterThan(1);
    for (const l of lines) expect(textWidth(l, 10)).toBeLessThanOrEqual(60);
  });

  it('lit la taille d’un JPEG et refuse le reste', () => {
    const sof = Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x01, 0x2c, 0x01, 0x90, 0x03, ...Array(9).fill(0)]);
    expect(jpegInfo(sof)).toEqual({ width: 400, height: 300, components: 3 });
    expect(jpegInfo(Buffer.from('\x89PNG\r\n', 'latin1'))).toBeNull();
  });

  it('produit un PDF 1.4 valide : table xref exacte, plusieurs pages', () => {
    const doc = new PdfDoc({ title: 'Passeport de Bamba', author: 'Xellou Sam' });
    doc.text(40, 800, 'Passeport de la bête (Bamba)', { size: 20, bold: true });
    doc.addPage();
    doc.text(40, 800, 'Page 2');
    const pdf = doc.toBuffer(new Date('2026-12-08T10:00:00Z'));
    const s = pdf.toString('latin1');
    expect(s.startsWith('%PDF-1.4')).toBe(true);
    expect(s).toContain('/Count 2');
    expect(s).toContain(String.raw`(Passeport de la b\352te \(Bamba\)) Tj`);
    // Chaque entrée de la table xref pointe exactement sur « n 0 obj ».
    const xref = s.slice(s.lastIndexOf('xref'));
    const offsets = [...xref.matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]));
    offsets.forEach((o, i) => expect(s.slice(o, o + `${i + 1} 0 obj`.length)).toBe(`${i + 1} 0 obj`));
    const start = Number(/startxref\n(\d+)/.exec(s)![1]);
    expect(s.slice(start, start + 4)).toBe('xref');
  });
});
