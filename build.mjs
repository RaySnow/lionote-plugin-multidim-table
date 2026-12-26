import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';
import { strToU8, zipSync } from 'fflate';
import { fileURLToPath } from 'node:url';

const folder = fileURLToPath(new URL('.', import.meta.url));
const path = name => new URL(name, import.meta.url);
const manifest = readFileSync(path('manifest.json'));
const { id, version } = JSON.parse(manifest);

const bundle = await build({
  absWorkingDir: folder,
  entryPoints: ['page.js'],
  bundle: true,
  write: false,
  platform: 'browser',
  target: 'chrome110',
  charset: 'utf8',
});
const js = bundle.outputFiles[0];
const styles = ['base.css', 'grid.css', 'board.css']
  .map(file => readFileSync(path(file), 'utf8')).join('\n');

// 桌面宿主使用原样的 <head> 注入 SDK。预览与打包都使用这一个页面。
const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>多维表格</title>
  <style>${styles}</style>
</head>
<body>
  <div id="app"></div>
  <script>${js.text.replace(/<\/script/gi, '<\\/script')}</script>
</body>
</html>
`;
writeFileSync(path('index.html'), html);
const archive = zipSync({
  'manifest.json': manifest,
  'index.html': strToU8(html),
}, { mtime: new Date(2020, 0, 1), level: 9 });
const filename = `${id}-${version}.zip`;
writeFileSync(path(filename), archive);
console.log(filename, archive.length, 'bytes');
console.log('SHA-256', createHash('sha256').update(archive).digest('hex'));
