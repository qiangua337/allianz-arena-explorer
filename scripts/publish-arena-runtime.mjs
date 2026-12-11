import assert from 'node:assert/strict';
import {copyFileSync,readFileSync,writeFileSync} from 'node:fs';
import {basename} from 'node:path';

const staging=new URL('../node_modules/.cache/arena-runtime/',import.meta.url);
const dist=new URL('../dist/',import.meta.url);
const {version}=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8'));
const [major,minor,patch]=version.split('.');
const release=major+minor+patch.padStart(2,'0');
const {outputs}=JSON.parse(readFileSync(new URL('meta.json',staging),'utf8'));
const runtime=Object.entries(outputs).find(([file])=>basename(file)==='arena-runtime.js')?.[1];
assert.ok(runtime,'esbuild must produce the arena application');
const engine=runtime.imports.filter(entry=>entry.kind==='import-statement').map(entry=>basename(entry.path));
assert.equal(engine.length,1,'the arena application must have one separate engine module');
assert.match(engine[0],/^arena-core-[A-Z\d]+\.js$/);

for(const file of ['arena-runtime.js',...engine])copyFileSync(new URL(file,staging),new URL(file,dist));
const home=new URL('index.html',dist),html=readFileSync(home,'utf8');
assert.match(html,/^  const arenaModules=.*;$/m,'the document must declare its generated preload URLs');
const urls=['./arena-runtime.js?v='+release,...engine.map(file=>'./'+file)];
writeFileSync(home,html.replace(/^  const arenaModules=.*;$/m,'  const arenaModules='+JSON.stringify(urls)+';'));
