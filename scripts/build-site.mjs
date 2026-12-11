// npm run site: builds the public website in _site/, for GitHub Pages or any web host: the homepage, the connect page
// and the two installers. SITE_DOMAIN (your own domain) writes the CNAME file GitHub Pages needs.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), out = path.join(root, '_site'), pub = path.join(root, 'public');
const pkg = createRequire(import.meta.url)('../package.json'), source = pkg.homepage.replace(/#.*$/, '');
const domain = (process.env.SITE_DOMAIN || '').trim(), site = domain ? `https://${domain}` : pkg.site.replace(/\/+$/, '');
// installed copies only answer the address in package.json, so Test connection would fail anywhere else
if (domain && new URL(pkg.site).origin !== site) throw new Error(`Set "site" in package.json to ${site} first, so Test connection works there.`);

const fill = (t) => t.replaceAll('__SITE__', site).replaceAll('__SOURCE__', source).replaceAll('https://github.com/InsightFlowHQ/insightflow', source);
fs.rmSync(out, { recursive: true, force: true });
for (const d of ['css', 'js', 'brand', 'lib']) fs.mkdirSync(path.join(out, d), { recursive: true });
for (const name of ['index', 'connect']) {
  const html = fill(fs.readFileSync(path.join(pub, name + '.html'), 'utf8')).replace('data-site=', 'data-published="1" data-site=')
    .replaceAll('href="/connect"', 'href="./connect.html"').replace(/(href|src)="\/(?!\/)/g, '$1="./')
    .replace('</head>', `<link rel="canonical" href="${site}/${name === 'index' ? '' : name + '.html'}">\n</head>`);
  fs.writeFileSync(path.join(out, name + '.html'), html);
}
for (const f of ['install.ps1', 'install.sh']) fs.writeFileSync(path.join(out, f), fill(fs.readFileSync(path.join(pub, f), 'utf8')).replaceAll('\r\n', '\n'));
for (const f of ['css/home.css', 'css/connect.css', 'js/home.js', 'js/connect.js']) fs.copyFileSync(path.join(pub, f), path.join(out, f));
for (const f of fs.readdirSync(path.join(pub, 'brand')).filter((f) => !f.startsWith('.'))) fs.copyFileSync(path.join(pub, 'brand', f), path.join(out, 'brand', f));
fs.copyFileSync(path.join(root, 'node_modules/echarts/dist/echarts.min.js'), path.join(out, 'lib/echarts.min.js'));
fs.writeFileSync(path.join(out, '.nojekyll'), '');
if (domain) fs.writeFileSync(path.join(out, 'CNAME'), domain + '\n');
console.log(`Website built in _site for ${site}`);
