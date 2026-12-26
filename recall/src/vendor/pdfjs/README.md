`pdfjs.mjs` is `dist/pdfjs.mjs` of npm's `unpdf` 3.1.0, unchanged: Mozilla's PDF.js built as one file for servers.
Renew it with `npm pack unpdf@<version>` and copy the same file and the two licences. Only `extract.ts` loads it, in a child process.
