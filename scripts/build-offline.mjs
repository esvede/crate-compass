// The offline package: one file, "Crate Compass.html", that opens by double-click from disk, plus a zip around it.
// Run with "npm run build:offline". It builds the normal app, then folds everything into the one file: the script and the
// styles inline, the typefaces as data URIs, and the import worker as a Blob worker. Node standard library and the Vite
// that is already a dev dependency; nothing is downloaded and the web build is not touched.
import { readFileSync, writeFileSync, mkdirSync, rmSync, readdirSync, statSync } from 'node:fs';
import { deflateRawSync, crc32 } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const root = new URL('../', import.meta.url);
const path = (p) => new URL(p, root);
const pkg = JSON.parse(readFileSync(path('package.json'), 'utf8'));
const shortVersion = pkg.version.split('.').slice(0, 2).join('.');

const outDir = path('dist-offline/');
const buildDir = path('dist-offline/.build/');
rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

await build({
  logLevel: 'warn',
  build: { outDir: fileURLToPath(buildDir), emptyOutDir: true, modulePreload: false, cssCodeSplit: false },
});

const html = readFileSync(new URL('index.html', buildDir), 'utf8');
const scriptSrc = /<script type="module" crossorigin src="\.\/([^"]+)"><\/script>/.exec(html)?.[1];
const cssHref = /<link rel="stylesheet" crossorigin href="\.\/([^"]+)">/.exec(html)?.[1];
if (!scriptSrc || !cssHref) throw new Error('The built index.html has a shape this script does not know: update scripts/build-offline.mjs.');

const dataUri = (file, type) => `data:${type};base64,${readFileSync(file).toString('base64')}`;

// Styles: the typefaces become data URIs.
let css = readFileSync(new URL(cssHref, buildDir), 'utf8');
let fontCount = 0;
css = css.replace(/url\(\.\.\/fonts\/([A-Za-z0-9-]+\.woff2)\)/g, (_, name) => {
  fontCount += 1;
  return `url(${dataUri(new URL(`fonts/${name}`, buildDir), 'font/woff2')})`;
});
if (fontCount === 0 || /url\((?!data:)/.test(css)) throw new Error('A stylesheet url() is left that is not inlined.');

// Script: a module worker from a file URL is refused on file://, so the worker source goes in as a Blob.
let js = readFileSync(new URL(scriptSrc, buildDir), 'utf8');
const workerCall = /new Worker\(new URL\(new URL\(`(worker-[A-Za-z0-9_-]+\.js)`,import\.meta\.url\)\.href,``\+import\.meta\.url\)(?:,\{[^}]*\})?\)/;
const workerFile = workerCall.exec(js)?.[1];
if (!workerFile) throw new Error('The import worker call has a shape this script does not know: update scripts/build-offline.mjs.');
const workerSource = readFileSync(new URL(`assets/${workerFile}`, buildDir), 'utf8');
if (/\bimport\s*\(|^\s*import\s|^\s*export\s|import\.meta/m.test(workerSource)) throw new Error('The worker is not self-contained.');
js = js.replace(workerCall, () => `new Worker(URL.createObjectURL(new Blob([${JSON.stringify(workerSource)}],{type:\`text/javascript\`})))`);
if (js.includes('import.meta')) throw new Error('import.meta is left in the script.');
// A literal "</script" inside the inlined code would end the tag early.
js = js.replaceAll('</script', '<' + '\\/script');

// No request leaves the page: the policy below makes the browser refuse anything but the inline parts.
const csp = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src data:; img-src data: blob:; worker-src blob:";
const page = html
  .replace(scriptSrc ? /<script type="module" crossorigin src="[^"]+"><\/script>\s*/ : '', '')
  .replace(/<link rel="stylesheet"[^>]*>\s*/, '')
  .replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${csp}" />\n    <link rel="icon" href="data:," />`)
  .replace('</head>', () => `<style>${css}</style>\n  </head>`)
  .replace('</body>', () => `  <script type="module">${js}</script>\n  </body>`);
if (/(?:src|href)="(?!#|data:)/.test(page.replace(/<meta name="description"[^>]*>/, ''))) throw new Error('The page still points at another file.');

const htmlName = 'Crate Compass.html';
writeFileSync(new URL(htmlName, outDir), page);

// The zip: the page, the licences and a short read me.
const readMe = [
  'Double-click "Crate Compass.html" to start it. It opens in your browser and needs no install and no internet.',
  'Your collection and sets stay in this browser on this computer: always use the same browser, and do not clear its site data.',
  'Make a back-up of your sets now and then with the Export buttons in the Set builder; keep your library file where it is.',
  '',
].join('\r\n');
const entries = [
  [htmlName, readFileSync(new URL(htmlName, outDir))],
  ['READ ME.txt', Buffer.from(readMe)],
  ['LICENSE.txt', readFileSync(path('LICENSE'))],
  ...readdirSync(new URL('public/fonts/', root))
    .filter((n) => n.endsWith('-OFL.txt'))
    .map((n) => [`Font licences/${n}`, readFileSync(new URL(`public/fonts/${n}`, root))]),
];

function zip(files) {
  const when = new Date(Date.UTC(2026, 10, 30, 12, 0, 0));
  const dosTime = (when.getUTCHours() << 11) | (when.getUTCMinutes() << 5) | (when.getUTCSeconds() >> 1);
  const dosDate = ((when.getUTCFullYear() - 1980) << 9) | ((when.getUTCMonth() + 1) << 5) | when.getUTCDate();
  const parts = [];
  const central = [];
  let offset = 0;
  for (const [name, data] of files) {
    const nameBytes = Buffer.from(name, 'utf8');
    const packed = deflateRawSync(data, { level: 9 });
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // names are UTF-8
    local.writeUInt16LE(8, 8); // deflate
    local.writeUInt16LE(dosTime, 10);
    local.writeUInt16LE(dosDate, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    parts.push(local, nameBytes, packed);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(20, 4);
    entry.writeUInt16LE(20, 6);
    entry.writeUInt16LE(0x0800, 8);
    entry.writeUInt16LE(8, 10);
    entry.writeUInt16LE(dosTime, 12);
    entry.writeUInt16LE(dosDate, 14);
    entry.writeUInt32LE(crc, 16);
    entry.writeUInt32LE(packed.length, 20);
    entry.writeUInt32LE(data.length, 24);
    entry.writeUInt16LE(nameBytes.length, 28);
    entry.writeUInt32LE(offset, 42);
    central.push(entry, nameBytes);
    offset += local.length + nameBytes.length + packed.length;
  }
  const centralBytes = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralBytes.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, centralBytes, end]);
}

const zipName = `crate-compass-offline-${shortVersion}.zip`;
writeFileSync(new URL(zipName, outDir), zip(entries));
rmSync(buildDir, { recursive: true, force: true });

for (const name of readdirSync(outDir)) console.log(`${name}: ${(statSync(new URL(name, outDir)).size / 1024).toFixed(0)} KB`);
