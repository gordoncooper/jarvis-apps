// English is said and written in two ways here: the American one, and the British one for everybody else.
export type English = "en-US" | "en-GB";

// The United States with its islands, Canada and the Philippines.
const AMERICAN = /^(?:US|PR|VI|GU|AS|MP|UM|CA|PH)$/;

/** Which way somebody hears and reads it, by where their browser is set to. */
export function englishOf(locale: string): English {
  try { return AMERICAN.test(new Intl.Locale(locale).maximize().region ?? "") ? "en-US" : "en-GB"; } catch { return "en-GB"; /* a page from before it said so */ }
}
