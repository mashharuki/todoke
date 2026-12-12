import { describe, expect, it } from "vitest";
import { decodeQr, modulesToPixels, qrModules } from "../src/offline/qr";
import { newKeys, payload, signToken } from "./helpers";

/** Draws the code the way a screen shows it, then reads it back the way the camera does. */
function roundTrip(text: string, scale: number): string | undefined {
  const { pixels, size } = modulesToPixels(qrModules(text), scale);
  return decodeQr(pixels, size, size);
}

describe("pass QR", () => {
  it("round-trips a real signed pass (about 700 characters) byte for byte", async () => {
    const { signer } = await newKeys();
    const pass = await signToken(payload(), signer);
    expect(pass.length).toBeGreaterThan(500);
    expect(roundTrip(pass, 4)).toBe(pass);
  });

  it("still reads when each module is only 3 pixels wide, as in a small camera frame", async () => {
    const { signer } = await newKeys();
    const pass = await signToken(payload(), signer);
    expect(roundTrip(pass, 3)).toBe(pass);
  });

  it("finds no code in a blank frame", () => {
    const blank = new Uint8ClampedArray(200 * 200 * 4).fill(255);
    expect(decodeQr(blank, 200, 200)).toBeUndefined();
  });
});
