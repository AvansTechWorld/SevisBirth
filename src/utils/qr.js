// src/utils/qr.js
// Local QR generation. Mirrors the working reference model: the app builds the
// OIDC4VP request URI itself and renders the QR on our own server, so the QR
// ALWAYS appears — it never depends on a remote SevisPass call succeeding.
//
// Uses the `qrcode` npm library when installed (run `npm install`), producing a
// genuinely scannable SVG. If the library isn't present, it falls back to a
// QR-pattern placeholder so the app still runs with zero install and never
// crashes. This is the switch from "server-mediated QR" (fragile) to
// "relying-party-generated QR" (robust).
import crypto from 'node:crypto';

let _lib = null;
let _tried = false;
async function lib() {
  if (_tried) return _lib;
  _tried = true;
  try {
    const m = await import('qrcode');
    _lib = m.default || m;
  } catch {
    _lib = null; // not installed — fall back
  }
  return _lib;
}

// True once the real library is available (used to report demo vs real QR).
export async function qrLibraryAvailable() {
  return (await lib()) != null;
}

// Render `text` to an SVG string. Real scannable QR when the library is present.
export async function makeQrSvg(text) {
  const q = await lib();
  if (q && typeof q.toString === 'function') {
    try {
      return await q.toString(String(text), {
        type: 'svg',
        errorCorrectionLevel: 'M',
        margin: 1,
        color: { dark: '#0C0F14', light: '#ffffff' },
      });
    } catch {
      /* fall through to placeholder */
    }
  }
  return placeholderSvg(text);
}

// Deterministic QR-looking placeholder (not scannable). Only used when the
// `qrcode` library isn't installed.
function placeholderSvg(seed) {
  const s = crypto.createHash('sha256').update(String(seed)).digest();
  let cells = '';
  for (let y = 0; y < 25; y++)
    for (let x = 0; x < 25; x++)
      if (s[(y * 25 + x) % s.length] % 3 === 0) cells += `<rect x="${x * 8}" y="${y * 8}" width="8" height="8"/>`;
  const finder = (fx, fy) =>
    `<rect x="${fx}" y="${fy}" width="56" height="56" fill="#0C0F14"/><rect x="${fx + 8}" y="${fy + 8}" width="40" height="40" fill="#fff"/><rect x="${fx + 16}" y="${fy + 16}" width="24" height="24" fill="#0C0F14"/>`;
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200">' +
    '<rect width="200" height="200" fill="#fff"/>' +
    `<g fill="#0C0F14">${cells}</g>` +
    finder(0, 0) + finder(144, 0) + finder(0, 144) +
    '</svg>'
  );
}
