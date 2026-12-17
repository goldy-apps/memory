import test from 'node:test';
import assert from 'node:assert/strict';
import {readJsonBody,publicRecord} from './request-utils.mjs';
test('split Chinese and emoji bytes decode without corruption',async()=>{
 const value={text:'金耀魔法记忆✨'};
 const bytes=Buffer.from(JSON.stringify(value));
 assert.deepEqual(await readJsonBody(Array.from(bytes,b=>Buffer.from([b]))),value);
});
test('body limit is byte based',async()=>{await assert.rejects(readJsonBody([Buffer.from('金耀')],5),{status:413})});
test('invalid UTF-8 and malformed JSON are rejected',async()=>{
 await assert.rejects(readJsonBody([Buffer.from([0x22,0xff,0x22])]));
 await assert.rejects(readJsonBody([Buffer.from('{')]));
});
test('public read shape does not expose internal Drive file id or HTML',()=>{
 const out=publicRecord({id:'a',text:'title',created:1,updated:2,_driveId:'private',_driveVersion:'3',document:{title:'title',plain:'body',html:'<p>body</p>'}});
 assert.equal(out.record_id,'a');assert.equal(out.revision,'3');assert.equal(out.document.plain,'body');
 assert.equal('_driveId' in out,false);assert.equal('html' in out.document,false);
});
