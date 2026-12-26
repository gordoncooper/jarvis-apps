import { formatValue, type UnitSystem } from "../../server/src/util/units.js";
import { seriesColour, type Theme } from "./theme.js";

export interface Point {
  at: number;
  min: number;
  max: number;
  mean: number;
}

interface ChartOptions {
  theme: Theme;
  units: UnitSystem;
  storedUnit: string;
  colourIndex: number;
  /** A curve through the points. Off by default, because it invents tides. */
  smooth: boolean;
}

const MARGIN = { top: 12, right: 12, bottom: 28, left: 52 };

/** A hole wider than this many steps is drawn as a hole and not as a straight line. */
const GAP_FACTOR = 2.5;

export function drawChart(canvas: HTMLCanvasElement, points: Point[], options: ChartOptions): void {
  const ctx = canvas.getContext("2d");
  if (!ctx || points.length === 0) return;
  const ratio = window.devicePixelRatio || 1;
  const { width, height } = canvas.getBoundingClientRect();
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  ctx.scale(ratio, ratio);

  const x = scale(points[0]!.at, points.at(-1)!.at, MARGIN.left, width - MARGIN.right);
  const [low, high] = paddedRange(points);
  const y = scale(low, high, height - MARGIN.bottom, MARGIN.top);
  const colour = seriesColour(options.theme, options.colourIndex);

  drawGrid(ctx, { low, high, y, width, options });
  for (const run of splitAtGaps(points)) {
    drawBand(ctx, run, x, y, colour);
    drawLine(ctx, run, x, y, colour, options.smooth);
  }
}

const scale = (d0: number, d1: number, r0: number, r1: number) => {
  const k = d1 === d0 ? 0 : (r1 - r0) / (d1 - d0);
  return (v: number) => r0 + (v - d0) * k;
};

/** Never less than a tenth of a unit high, or a calm day looks like an earthquake. */
export function paddedRange(points: Point[]): [number, number] {
  let low = Infinity;
  let high = -Infinity;
  for (const p of points) {
    if (p.min < low) low = p.min;
    if (p.max > high) high = p.max;
  }
  const pad = Math.max((high - low) * 0.06, 0.05);
  return [low - pad, high + pad];
}

export function splitAtGaps(points: Point[]): Point[][] {
  if (points.length < 3) return [points];
  const steps = points.slice(1).map((p, i) => p.at - points[i]!.at).sort((a, b) => a - b);
  const usual = steps[Math.floor(steps.length / 2)]!;
  const runs: Point[][] = [[points[0]!]];
  for (let i = 1; i < points.length; i++) {
    if (points[i]!.at - points[i - 1]!.at > usual * GAP_FACTOR) runs.push([]);
    runs.at(-1)!.push(points[i]!);
  }
  return runs;
}

type Scale = (v: number) => number;

function drawBand(ctx: CanvasRenderingContext2D, run: Point[], x: Scale, y: Scale, colour: string): void {
  ctx.beginPath();
  run.forEach((p) => ctx.lineTo(x(p.at), y(p.max)));
  [...run].reverse().forEach((p) => ctx.lineTo(x(p.at), y(p.min)));
  ctx.closePath();
  ctx.globalAlpha = 0.18;
  ctx.fillStyle = colour;
  ctx.fill();
  ctx.globalAlpha = 1;
}

function drawLine(ctx: CanvasRenderingContext2D, run: Point[], x: Scale, y: Scale, colour: string, smooth: boolean): void {
  ctx.beginPath();
  run.forEach((p, i) => {
    const px = x(p.at);
    const py = y(p.mean);
    if (!smooth || i === 0) return ctx.lineTo(px, py);
    const before = run[i - 1]!;
    const middle = (x(before.at) + px) / 2;
    ctx.bezierCurveTo(middle, y(before.mean), middle, py, px, py);
  });
  ctx.lineWidth = 1.75;
  ctx.lineJoin = "round";
  ctx.strokeStyle = colour;
  ctx.stroke();
}

function drawGrid(
  ctx: CanvasRenderingContext2D,
  g: { low: number; high: number; y: Scale; width: number; options: ChartOptions },
): void {
  ctx.font = "11px system-ui";
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  for (const tick of niceTicks(g.low, g.high, 5)) {
    const py = Math.round(g.y(tick)) + 0.5;
    ctx.strokeStyle = g.options.theme.grid;
    ctx.beginPath();
    ctx.moveTo(MARGIN.left, py);
    ctx.lineTo(g.width - MARGIN.right, py);
    ctx.stroke();
    ctx.fillStyle = g.options.theme.quietText;
    ctx.fillText(formatValue(tick, g.options.storedUnit, g.options.units), MARGIN.left - 6, py);
  }
}

/** Steps of 1, 2 or 5 times a power of ten, because nobody can add 0.35 in their head. */
export function niceTicks(low: number, high: number, wanted: number): number[] {
  const rough = (high - low) / wanted;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((m) => m * power).find((s) => s >= rough)!;
  const ticks: number[] = [];
  for (let t = Math.ceil(low / step) * step; t <= high; t += step) ticks.push(Number(t.toPrecision(12)));
  return ticks;
}
