export const log = (what: string, ...more: unknown[]) => { if (!process.env.QUIET) console.log(new Date().toISOString(), what, ...more) }
