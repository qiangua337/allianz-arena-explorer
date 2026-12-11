import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {gzipSync} from 'node:zlib';

const read=file=>readFileSync(new URL('../dist/'+file,import.meta.url),'utf8');

test('the combined arena stylesheet preserves source order and is current',()=>{
 const script=new URL('../scripts/build-front-door.mjs',import.meta.url);
 const result=spawnSync(process.execPath,[fileURLToPath(script),'--check'],{encoding:'utf8'});
 assert.equal(result.status,0,result.stderr);
});

test('a deep scene link preloads two balanced modules and ordinary entry stays lightweight',()=>{
 const html=read('index.html'),bundle=read('arena-bootstrap.js');
 assert.match(html,/<script type="module" src="arena-bootstrap\.js\?v=\d+"/);
 assert.equal(html.match(/rel="modulepreload" href="\.\/arena-bootstrap\.js\?(v=\d+)"/)?.[1],html.match(/src="arena-bootstrap\.js\?(v=\d+)"/)?.[1]);
 const modules=JSON.parse(html.match(/^  const arenaModules=(\[.*\]);$/m)[1]);
 assert.match(modules[0],/^\.\/arena-runtime\.js\?v=\d+$/);
 assert.match(modules[1],/^\.\/arena-core-[A-Z\d]+\.js$/);
 assert.equal(modules.length,2);
 assert.match(bundle,/import\(arenaModules\[0\]\)/);
 assert.match(html,/if\(directVisit\)\{[\s\S]{0,140}preloadArenaModules\(\)/);
 assert.match(html,/preloadMobileLighting\(arenaParams\.get\('night'\)==='1'\)/);
 assert.match(bundle,/preloadMobileLighting\(/);
 assert.match(html,/hint\.as='fetch';hint\.href=href;hint\.crossOrigin='anonymous';hint\.fetchPriority='low'/);
 assert.match(html,/onerror="[^"]*directVisit\)failDirectVisitBootstrap\(\)/);
 assert.match(html,/directVisit\?setTimeout\(failDirectVisitBootstrap,35000\)/);
 assert.match(html,/history\.state\?\.arenaVisitRetried/);
 assert.match(bundle,/retryArenaVisit\(\)/);
 assert.match(bundle,/clearTimeout\(arenaBootstrapDeadline\)/);
 assert.doesNotMatch(bundle,/WebGLRenderer|assets\/pbr\/|athlete-materials/);
 const runtime=read('arena-runtime.js');
 assert.ok(runtime.includes(modules[1]),'browser preloads the same content-addressed engine the application imports');
 assert.doesNotMatch(runtime,/from\s*["']three["']/);
 const engine=read(modules[1].slice(2));
 assert.match(engine,/WebGLRenderer/);
 const compressed=[gzipSync(runtime).length,gzipSync(engine).length];
 assert.ok(Math.max(...compressed)<350000,'a cold visit no longer relies on one large script transfer');
 assert.ok(compressed.reduce((sum,bytes)=>sum+bytes,0)<550000,'splitting does not exhaust the combined transfer budget');
 assert.match(read('_headers'),/\/arena-core-\*\s+! Cache-Control\s+Cache-Control: public, max-age=31536000, immutable/);
 assert.match(html,/if\(arenaInvite\)\{[\s\S]{0,140}arenaCSS\.media='print'/);
});
