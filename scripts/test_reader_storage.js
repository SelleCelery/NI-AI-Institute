'use strict';
// Run the real browser storage implementation against actual public reference data.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const ROOT=path.resolve(__dirname,'..');
const R=require('../navigator/assets/reader_storage.js');
const contract=require('./reader_contract.json');
function data(file,variable){const s=fs.readFileSync(path.join(ROOT,'navigator/data',file),'utf8').trim();assert(s.startsWith('window.'+variable+' = '));return JSON.parse(s.slice(('window.'+variable+' = ').length,-1))}
const c=data('catalog.js','NI_CATALOG'),m=data('manual_catalog.js','NI_MANUAL_CATALOG'),l=data('learning.js','NI_LEARNING');
const ctx={seeds:new Map(l.seeds.map(s=>[s.id,s])),articles:new Set([...c.articles,...m.articles].map(a=>a.id)),episodes:new Set(l.story.episodes.map(e=>e.number)),aliases:c.id_aliases||{}};
assert.equal(R.KEY,contract.storage_key);assert.equal(R.CARD_PREFIX,contract.card_prefix);assert.deepEqual([...R.SCHEMAS],contract.schemas);
class Storage {
 constructor(){this.map=new Map;this.fail=null}
 get length(){return this.map.size}
 key(i){return [...this.map.keys()][i]??null}
 getItem(k){return this.map.get(k)??null}
 setItem(k,v){if(this.fail&&this.fail(k))throw Error('simulated quota failure');this.map.set(k,String(v))}
 removeItem(k){this.map.delete(k)}
}
const ids=Object.keys(contract.seed_paths),first=ids[0],second=ids[1],article=contract.article_ids[0];
const b=contract.seed_paths[first].beta_paths[0],g=contract.seed_paths[first].gamma_paths[0];
const prior=R.initial();
prior.resources[first]={alpha:true,beta:'長期保存のβメモ',gamma:'別分野のγメモ',beta_checks:b?[b]:[],gamma_checks:g?[g]:[]};
prior.feedback[article]='編集メモ';
prior.read=[1];prior.ideas=[{seeds:[first,second],text:'着想'}];prior.mood='leaf';
const old=JSON.parse(JSON.stringify(prior));old.schema='ni-reader-state-0.1';delete old.resources[first].beta_checks;delete old.resources[first].gamma_checks;
const upgraded=R.decode(old,ctx);assert.equal(upgraded.schema,R.SCHEMA);assert.equal(upgraded.resources[first].beta,old.resources[first].beta);assert.deepEqual(upgraded.resources[first].beta_checks,[]);assert.deepEqual(upgraded.ideas,old.ideas);assert.deepEqual(upgraded.feedback,old.feedback);assert.deepEqual(upgraded.read,old.read);
assert.deepEqual(R.decode(prior,ctx),prior);
const long=JSON.parse(JSON.stringify(prior));long.resources[first].beta='あ'.repeat(5000);long.feedback[article]='い'.repeat(5000);assert.deepEqual(R.decode(long,ctx),long);
for(const [from,to] of Object.entries(ctx.aliases)){
 const x=R.initial();x.feedback[from]='旧';x.feedback[to]='新';assert.equal(R.decode(x,ctx).feedback[to],'新\n\n【旧記事IDのメモ】\n旧');
}
let storage=new Storage,reader=R.create(()=>storage,ctx);
assert.deepEqual(reader.load().state,R.initial());reader.write(prior);
const original=storage.getItem(R.KEY);
for(const bad of [
 {...prior,schema:'future'},
 {...prior,resources:{...prior.resources,'unknown':prior.resources[first]}},
 {...prior,feedback:{...prior.feedback,'unknown':'keep me'}},
 {...prior,resources:{[first]:{...prior.resources[first],beta_checks:['unknown-path']}}},
 {...prior,ideas:[{seeds:[first,'unknown'],text:'keep me'}]},
 {...prior,read:[999]},
 {...prior,ideas:null},
 {...prior,extra:'unknown field'},
 JSON.parse('{"schema":"ni-reader-state-0.2","resources":{"__proto__":{}},"read":[],"feedback":{},"ideas":[],"mood":"walk"}')
]){
 assert.throws(()=>reader.replace(bad,prior,'bad'));
 assert.equal(storage.getItem(R.KEY),original);assert.equal(reader.listCards().length,0);
}
const c1=reader.makeCard(prior),c2=reader.makeCard(prior);
assert.notEqual(c1.id,c2.id);assert.equal(reader.listCards().length,2);assert.notEqual(R.filename(),R.filename());assert.match(R.filename(c1.id),/^ni-ai-reader-\d{4}-\d{2}-\d{2}_/);
assert.equal(storage.getItem(R.KEY),original);
const reset=R.initial();
storage.fail=k=>k.startsWith(R.CARD_PREFIX);
assert.throws(()=>reader.replace(reset,prior,'initialization'));assert.equal(storage.getItem(R.KEY),original);assert.equal(reader.listCards().length,2);
storage.fail=k=>k===R.KEY;
assert.throws(()=>reader.replace(reset,prior,'initialization'));assert.equal(storage.getItem(R.KEY),original);assert.equal(reader.listCards().length,3);
storage.fail=null;
assert.deepEqual(reader.replace(reset,prior,'initialization'),reset);assert.deepEqual(JSON.parse(storage.getItem(R.KEY)),reset);assert.equal(reader.listCards().length,4);
assert.deepEqual(reader.replace(c1.payload,reset,'restore'),prior);
assert.deepEqual(JSON.parse(storage.getItem(R.KEY)),prior);assert.equal(reader.listCards().length,5);
reader.removeCard(c2.id);assert.equal(reader.listCards().length,4);assert.deepEqual(JSON.parse(storage.getItem(R.KEY)),prior);
const reload=R.create(()=>storage,ctx);assert.deepEqual(reload.load().state,prior);assert.equal(reload.listCards().length,4);
reader.write(reset);
assert.throws(()=>reload.write(prior));assert.deepEqual(JSON.parse(storage.getItem(R.KEY)),reset);
const broken=new Storage;broken.setItem(R.KEY,'{bad json');
const blocked=R.create(()=>broken,ctx);assert(blocked.load().error);assert.equal(blocked.rawRecovery(),'{bad json');
assert.throws(()=>blocked.write(prior));assert.throws(()=>blocked.replace(prior,R.initial(),'import'));assert.equal(broken.getItem(R.KEY),'{bad json');
broken.setItem(R.KEY,JSON.stringify({...prior,schema:'future'}));
const future=R.create(()=>broken,ctx);assert(future.load().error);assert.throws(()=>future.write(prior));assert.equal(JSON.parse(broken.getItem(R.KEY)).schema,'future');
const legacy=new Storage;legacy.setItem(R.KEY,JSON.stringify(old));const migrated=R.create(()=>legacy,ctx);assert.deepEqual(migrated.load().state,upgraded);assert.equal(JSON.parse(legacy.getItem(R.KEY)).schema,'ni-reader-state-0.1');migrated.write(upgraded);assert.deepEqual(JSON.parse(legacy.getItem(R.KEY)),upgraded);
const split=new Storage,splitReader=R.create(()=>split,ctx);splitReader.load();splitReader.write(prior);
const unsaved=JSON.parse(JSON.stringify(prior));unsaved.feedback[article]='temporary';split.fail=k=>k===R.KEY;assert.throws(()=>splitReader.write(unsaved));split.fail=null;
splitReader.replace(reset,unsaved,'before replace');assert.equal(splitReader.listCards().length,2);
assert.deepEqual(new Set(splitReader.listCards().map(c=>c.payload.feedback[article])),new Set(['編集メモ','temporary']));
const failed=R.create(()=>{throw Error('storage unavailable')},ctx);assert(failed.load().error);assert.throws(()=>failed.write(prior));
console.log('PASS: reader storage compatibility, legacy JSON, stable keys, invalid imports, independent snapshots, quota and write failures, reload, concurrent change protection.');
