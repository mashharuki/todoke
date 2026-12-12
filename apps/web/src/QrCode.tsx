import { useMemo } from "react";
import { QUIET_ZONE, qrModules } from "./offline/qr";

/**
 * A QR code as one SVG path (crisp at any size, no canvas). Dark modules on a white ground with
 * the quiet zone, whatever the page colors are: scanners need that contrast.
 */
export function QrCode({ value, label }: { value: string; label: string }) {
  const { path, size } = useMemo(() => {
    const modules = qrModules(value);
    const runs: string[] = [];
    modules.forEach((row, y) => {
      let x = 0;
      while (x < row.length) {
        if (!row[x]) {
          x += 1;
          continue;
        }
        const start = x;
        while (row[x]) x += 1;
        runs.push(`M${start + QUIET_ZONE} ${y + QUIET_ZONE}h${x - start}v1h-${x - start}z`);
      }
    });
    return { path: runs.join(""), size: modules.length + QUIET_ZONE * 2 };
  }, [value]);

  return (
    <svg
      className="qr"
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={label}
      shapeRendering="crispEdges"
    >
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}
