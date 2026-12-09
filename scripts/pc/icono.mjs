// Dibuja el ícono del programa de PC (packages/desktop/build/icono.ico), sin dependencias.
// Es el menú en chiquito: el rectángulo alto del cuerpo a la izquierda y dos cuadros a la
// derecha, sobre el verde del tema. Para cambiarlo: tocar FORMAS o los colores y correr
//   node scripts/pc/icono.mjs
// (o reemplazar el .ico por otro, con el mismo nombre).
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync, crc32 } from 'node:zlib';

const FONDO = [0x2e, 0x6b, 0x5a]; // tokens.color.accent
const CUADROS = [0xff, 0xfd, 0xf8]; // tokens.color.surface
const TAMANOS = [16, 24, 32, 48, 64, 128, 256];

// Rectángulos redondeados en coordenadas de 0 a 1: [x1, y1, x2, y2, radio].
const BASE = [0.03, 0.03, 0.97, 0.97, 0.2];
const FORMAS = [
  [0.2, 0.2, 0.47, 0.8, 0.07],
  [0.53, 0.2, 0.8, 0.47, 0.07],
  [0.53, 0.53, 0.8, 0.8, 0.07],
];

function adentro([x1, y1, x2, y2, r], x, y) {
  const qx = Math.abs(x - (x1 + x2) / 2) - ((x2 - x1) / 2 - r);
  const qy = Math.abs(y - (y1 + y2) / 2) - ((y2 - y1) / 2 - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r < 0;
}

/** Píxeles RGBA; cada píxel mira 4 × 4 puntos, así los bordes salen suaves. */
function dibujar(size) {
  const pixels = Buffer.alloc(size * size * 4);
  const n = 4;
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let base = 0;
      let cuadro = 0;
      for (let sy = 0; sy < n; sy++) {
        for (let sx = 0; sx < n; sx++) {
          const x = (px + (sx + 0.5) / n) / size;
          const y = (py + (sy + 0.5) / n) / size;
          if (adentro(BASE, x, y)) base++;
          if (FORMAS.some((f) => adentro(f, x, y))) cuadro++;
        }
      }
      const t = base ? cuadro / base : 0;
      const i = (py * size + px) * 4;
      for (let c = 0; c < 3; c++) pixels[i + c] = Math.round(FONDO[c] * (1 - t) + CUADROS[c] * t);
      pixels[i + 3] = Math.round((base / (n * n)) * 255);
    }
  }
  return pixels;
}

function png(size, pixels) {
  const chunk = (type, data) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(data.length, 0);
    head.write(type, 4, 'latin1');
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
    return Buffer.concat([head, data, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr.set([8, 6, 0, 0, 0], 8); // 8 bits, RGBA
  const rows = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) pixels.copy(rows, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(rows, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Un .ico con un PNG por tamaño (Windows lo acepta así desde Vista). */
function ico(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = 6 + 16 * images.length;
  const entries = images.map(({ size, data }) => {
    const e = Buffer.alloc(16);
    e[0] = size >= 256 ? 0 : size;
    e[1] = size >= 256 ? 0 : size;
    e.writeUInt16LE(1, 4);
    e.writeUInt16LE(32, 6);
    e.writeUInt32LE(data.length, 8);
    e.writeUInt32LE(offset, 12);
    offset += data.length;
    return e;
  });
  return Buffer.concat([header, ...entries, ...images.map((i) => i.data)]);
}

const destino = join(dirname(fileURLToPath(import.meta.url)), '../../packages/desktop/build/icono.ico');
mkdirSync(dirname(destino), { recursive: true });
writeFileSync(destino, ico(TAMANOS.map((size) => ({ size, data: png(size, dibujar(size)) }))));
console.log(`Ícono guardado en ${destino}`);
