export interface Theme {
  name: "light" | "dark";
  background: string;
  text: string;
  quietText: string;
  grid: string;
  alert: string;
  series: readonly string[];
}

/** Eight colours that stay apart for the common kinds of colour-blindness. Red is for alerts only. */
const SERIES_LIGHT = ["#1f6f8b", "#d97b29", "#3f7d4e", "#7a5aa6", "#a8862a", "#3b4c9b", "#8c5a3c", "#4b9e9a"] as const;
const SERIES_DARK = ["#6fc3df", "#f2a65a", "#83c490", "#b79be0", "#dcbf63", "#8fa0ee", "#c99a7b", "#86d3cf"] as const;

export const light: Theme = {
  name: "light",
  background: "#fbfaf7",
  text: "#1d2a30",
  quietText: "#6b7a80",
  grid: "#e2e0d8",
  alert: "#c0392b",
  series: SERIES_LIGHT,
};

export const dark: Theme = {
  name: "dark",
  background: "#10181c",
  text: "#e6ecee",
  quietText: "#8a999f",
  grid: "#24323a",
  alert: "#ff7a6b",
  series: SERIES_DARK,
};

export function pickTheme(setting: "light" | "dark" | "auto", prefersDark: boolean): Theme {
  if (setting === "auto") return prefersDark ? dark : light;
  return setting === "dark" ? dark : light;
}

export const seriesColour = (theme: Theme, index: number) => theme.series[index % theme.series.length]!;
