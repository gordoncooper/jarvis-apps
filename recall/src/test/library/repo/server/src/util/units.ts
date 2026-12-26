export type UnitSystem = "metric" | "imperial" | "nautical";

export const METRES_PER_FOOT = 0.3048;
export const KNOTS_PER_METRE_PER_SECOND = 1.943844;
export const HPA_PER_INCH_OF_MERCURY = 33.8639;

export const celsiusToFahrenheit = (c: number) => c * 1.8 + 32;
export const fahrenheitToCelsius = (f: number) => (f - 32) / 1.8;
export const metresToFeet = (m: number) => m / METRES_PER_FOOT;
export const millimetresToInches = (mm: number) => mm / 25.4;

interface Display {
  unit: string;
  decimals: number;
  convert: (value: number) => number;
}

const same = (unit: string, decimals: number): Display => ({ unit, decimals, convert: (v) => v });

/** What we store on the left, what people see on the right. Storage is always metric. */
const TABLE: Record<string, Record<UnitSystem, Display>> = {
  m: {
    metric: same("m", 2),
    imperial: { unit: "ft", decimals: 1, convert: metresToFeet },
    nautical: { unit: "ft", decimals: 1, convert: metresToFeet },
  },
  degC: {
    metric: same("°C", 1),
    imperial: { unit: "°F", decimals: 0, convert: celsiusToFahrenheit },
    nautical: same("°C", 1),
  },
  "m/s": {
    metric: same("m/s", 1),
    imperial: { unit: "mph", decimals: 0, convert: (v) => v * 2.236936 },
    nautical: { unit: "kn", decimals: 0, convert: (v) => v * KNOTS_PER_METRE_PER_SECOND },
  },
  hPa: {
    metric: same("hPa", 0),
    imperial: { unit: "inHg", decimals: 2, convert: (v) => v / HPA_PER_INCH_OF_MERCURY },
    nautical: same("mb", 0),
  },
  mm: {
    metric: same("mm", 1),
    imperial: { unit: "in", decimals: 2, convert: millimetresToInches },
    nautical: same("mm", 1),
  },
};

export function formatValue(value: number, storedUnit: string | null, system: UnitSystem): string {
  const display = storedUnit ? TABLE[storedUnit]?.[system] : undefined;
  if (!display) return storedUnit ? `${value} ${storedUnit}` : String(value);
  // Minus nought is a fine number and a silly thing to show somebody.
  const shown = display.convert(value).toFixed(display.decimals).replace(/^-(0(?:\.0+)?)$/, "$1");
  return `${shown} ${display.unit}`;
}
