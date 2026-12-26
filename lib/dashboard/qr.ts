// The store link as a QR code (OS-share's QR code panel): the dark squares of
// the code, and a plain black-on-white SVG of it to print. Byte mode, medium
// error correction, the smallest size that fits.
import qrcode from "qrcode-generator";

/** The code's squares, row by row: true where the square is dark. */
export function qrModules(text: string): boolean[][] {
  const qr = qrcode(0, "M");
  // The package keeps one byte per character, so the text goes in as its
  // UTF-8 bytes: a link with any letters encodes as it reads.
  qr.addData(String.fromCharCode(...new TextEncoder().encode(text)), "Byte");
  qr.make();
  const n = qr.getModuleCount();
  return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => qr.isDark(r, c)));
}

/** One path for every dark square, in units of one square, offset by `margin` squares. */
export function qrPath(modules: boolean[][], margin = 0): string {
  const parts: string[] = [];
  modules.forEach((row, r) =>
    row.forEach((dark, c) => {
      if (dark) parts.push(`M${c + margin} ${r + margin}h1v1h-1z`);
    }),
  );
  return parts.join("");
}

/** A printable SVG: black squares on white, with the four-square quiet zone the code needs. */
export function qrSvg(text: string): string {
  const modules = qrModules(text);
  const size = modules.length + 8;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size * 10}" height="${size * 10}" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="#FFFFFF"/><path fill="#000000" d="${qrPath(modules, 4)}"/></svg>`;
}
