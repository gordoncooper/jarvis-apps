`pdfjs.mjs` is `dist/pdfjs.mjs` of npm's `unpdf` 3.1.0, unchanged: Mozilla's PDF.js built as one file for servers.
`tools/vendor.sh` renews it. Only `extract.ts` loads it, in a child process.
