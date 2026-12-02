import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {checkInstallation} from '../tools/check-installation.mjs';
test('Community has one exact public Core dependency and no managed login or private source dependency',async()=>{
 const manifest=JSON.parse(await readFile(new URL('../package.json',import.meta.url)));
 assert.deepEqual(Object.keys(manifest.dependencies),['@categori/es-risk-lens-core']);
 assert.match(manifest.dependencies['@categori/es-risk-lens-core'],/^git\+https:\/\/github.com\/categori-se\/es-risk-lens-core\.git#[a-f0-9]{40}$/);
 assert.deepEqual(manifest.overrides,{exceljs:{uuid:'11.1.1'}});
 assert.equal(manifest.license,'Apache-2.0');
});
test('manual synthetic dossier can be issued, partitioned and restored without a managed service',async()=>{assert.equal((await checkInstallation()).passed,true);});
