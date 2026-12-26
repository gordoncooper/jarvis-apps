// Takes the README's picture: the sample's verdict on a desk.
//   BUN=bun node tools/picture.mjs       writes picture.webp, beside src/; needs Playwright, and Python with Pillow
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { onSample, root } from '../test/sample.mjs';

const SMALLER = `
import io, sys
from PIL import Image
im = Image.open(io.BytesIO(sys.stdin.buffer.read())).convert('RGB')
im.resize((im.width // 2, im.height // 2), Image.LANCZOS).save(sys.argv[1], quality=82, method=6)
`;
await onSample(async (open) => {
  const png = await (await open('', { width: 1280, height: 900 })).screenshot();
  execFileSync('python3', ['-c', SMALLER, join(root, '..', 'picture.webp')], { input: png });
}, { deviceScaleFactor: 2 });
