// track/homography.js: 3×3 maps from a plane to the picture, row by row in an array of nine.

export const mul = (A, B) => {
  const o = new Array(9);
  for (let r = 0; r < 9; r += 3) for (let c = 0; c < 3; c++) o[r + c] = A[r] * B[c] + A[r + 1] * B[c + 3] + A[r + 2] * B[c + 6];
  return o;
};

export function inverse(m) {
  const [a, b, c, d, e, f, g, h, i] = m, A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, D = a * A + b * B + c * C;
  if (!Number.isFinite(1 / D)) return null;
  return [A / D, (c * h - b * i) / D, (b * f - c * e) / D, B / D, (a * i - c * g) / D, (c * d - a * f) / D, C / D, (b * g - a * h) / D, (a * e - b * d) / D];
}

export const apply = (H, x, y) => { const w = H[6] * x + H[7] * y + H[8]; return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w]; };

/** The plane's square from (-1,-1) to (1,1) onto four corners: top left, top right, bottom right, bottom left. */
export function fromCorners([a, b, c, d]) {
  // unit square first (Heckbert), then from -1..1 to 0..1
  const sx = a[0] - b[0] + c[0] - d[0], sy = a[1] - b[1] + c[1] - d[1], x1 = b[0] - c[0], x2 = d[0] - c[0], y1 = b[1] - c[1], y2 = d[1] - c[1], D = x1 * y2 - x2 * y1;
  if (!Number.isFinite(1 / D)) return null;
  const g = (sx * y2 - x2 * sy) / D, h = (x1 * sy - sx * y1) / D;
  const U = [b[0] - a[0] + g * b[0], d[0] - a[0] + h * d[0], a[0], b[1] - a[1] + g * b[1], d[1] - a[1] + h * d[1], a[1], g, h, 1];
  return mul(U, [0.5, 0, 0.5, 0, 0.5, 0.5, 0, 0, 1]);
}

export const corners = (H) => [apply(H, -1, -1), apply(H, 1, -1), apply(H, 1, 1), apply(H, -1, 1)];

/** How the picture moves with the plane at a point: [dX/dx, dX/dy, dY/dx, dY/dy]. */
export function jacobian(H, x = 0, y = 0) {
  const w = H[6] * x + H[7] * y + H[8], X = (H[0] * x + H[1] * y + H[2]) / w, Y = (H[3] * x + H[4] * y + H[5]) / w;
  return [(H[0] - X * H[6]) / w, (H[1] - X * H[7]) / w, (H[3] - Y * H[6]) / w, (H[4] - Y * H[7]) / w];
}
