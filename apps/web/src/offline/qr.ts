import jsQR from "jsqr";
import { encode } from "uqr";

/**
 * The pass as a QR code: the same string the screen shows (`<payload>.<signature>`, ASCII), so the
 * register can read it with a camera instead of pasting. Error correction M: a screen is read
 * from a short distance, and a lower level keeps the modules big enough for a long token.
 */
export function qrModules(text: string): boolean[][] {
  return encode(text, { ecc: "M", border: 0 }).data;
}

/** Quiet zone around the code, in modules (the QR standard asks for 4). */
export const QUIET_ZONE = 4;

/** Reads one QR code out of a camera frame (RGBA pixels). Undefined when there is none. */
export function decodeQr(pixels: Uint8ClampedArray, width: number, height: number) {
  return jsQR(pixels, width, height, { inversionAttempts: "dontInvert" })?.data;
}

/** Renders modules as RGBA pixels with the quiet zone, `scale` pixels per module (tests, decoding). */
export function modulesToPixels(modules: boolean[][], scale: number) {
  const size = (modules.length + QUIET_ZONE * 2) * scale;
  const pixels = new Uint8ClampedArray(size * size * 4).fill(255);
  modules.forEach((row, y) => {
    row.forEach((dark, x) => {
      if (!dark) return;
      for (let dy = 0; dy < scale; dy++) {
        for (let dx = 0; dx < scale; dx++) {
          const px = ((y + QUIET_ZONE) * scale + dy) * size + (x + QUIET_ZONE) * scale + dx;
          pixels.fill(0, px * 4, px * 4 + 3);
        }
      }
    });
  });
  return { pixels, size };
}
