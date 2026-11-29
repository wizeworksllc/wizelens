// Where a screenshot zooms to: the point (0-1 of the image), the scale, and the row to outline, in % of the image.
export type Focus = { x: number; y: number; scale: number; ring: [left: number, top: number, width: number, height: number]; tag: string };

// A real screenshot: its file, the address in its browser bar, its source line, and the caption under it.
export type Shot = {
  src: string;
  width: number;
  height: number;
  bar: string;
  alt: string;
  source: [string, string?];
  caption: string;
  focus?: Focus;
};
