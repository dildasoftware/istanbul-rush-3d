// Tek dosyalık oyun derlemesi: src/main.js -> docs/index.html (GitHub Pages) ve dist/index.html
import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const watch = process.argv.includes('--watch');

async function build() {
  const res = await esbuild.build({
    entryPoints: [path.join(root, 'src/main.js')],
    bundle: true, minify: !process.argv.includes('--dev'), format: 'esm', target: ['es2020'], write: false, legalComments: 'none',
  });
  const js = res.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
  const html = fs.readFileSync(path.join(root, 'src/index.html'), 'utf8').replace('/*__BUNDLE__*/', () => js);
  for (const dir of ['docs']) {
    fs.mkdirSync(path.join(root, dir), { recursive: true });
    fs.writeFileSync(path.join(root, dir, 'index.html'), html);
  }
  console.log(`build ok: ${(html.length / 1024).toFixed(0)} KB`);
}
await build();
if (watch) {
  fs.watch(path.join(root, 'src'), { recursive: true }, () => build().catch((e) => console.error(e.message)));
}
