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

test('the browser has one startup module and defers the 3D engine until entry',()=>{
 const html=read('index.html'),bundle=read('arena-bootstrap.js');
 assert.match(html,/<script type="module" src="arena-bootstrap\.js\?v=\d+"/);
 assert.equal(html.match(/rel="modulepreload" href="\.\/arena-bootstrap\.js\?(v=\d+)"/)?.[1],html.match(/src="arena-bootstrap\.js\?(v=\d+)"/)?.[1]);
 assert.match(bundle,/import\(["']\.\/arena-runtime\.js\?v=\d+["']\)/);
 assert.doesNotMatch(bundle,/WebGLRenderer|assets\/pbr\/|athlete-materials/);
 const runtime=read('arena-runtime.js');
 assert.match(runtime,/WebGLRenderer/);
 assert.doesNotMatch(runtime,/from\s*["']three["']/);
 assert.ok(gzipSync(runtime).length<550000,'the deferred bundle stays within its compressed transfer budget');
 assert.match(html,/if\(arenaInvite\)\{[\s\S]{0,140}arenaCSS\.media='print'/);
});
