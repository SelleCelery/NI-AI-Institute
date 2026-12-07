'use strict';
/* Reader compatibility contract: do not change KEY, CARD_PREFIX or accepted schemas
   without an explicit, tested migration. IDs are durable reader-data references.
   Validate before replacing; never overwrite an unreadable or concurrently changed
   live record; never silently discard unknown references. Save cards are local
   snapshots, not an off-device backup. See scripts/reader_contract.json and tests. */
(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.NI_READER_STORAGE=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
 const KEY='ni-ai-navigator-preview-v03-reader';
 const CARD_PREFIX=KEY+':save-card:';
 const SCHEMAS=Object.freeze(['ni-reader-state-0.1','ni-reader-state-0.2']);
 const SCHEMA=SCHEMAS[1];
 const initial=()=>({schema:SCHEMA,resources:{},read:[],feedback:{},ideas:[],mood:'walk'});
 const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
 const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
 const require=(ok,msg)=>{if(!ok)throw Error(msg)};
 const safeKey=k=>!['__proto__','constructor','prototype'].includes(k);
 const fields=(o,required,optional=[],where='記録')=>{
  require(object(o)&&required.every(k=>own(o,k))&&Object.keys(o).every(k=>safeKey(k)&&[...required,...optional].includes(k)),where+'：未対応の構造です');
 };
 const uniq=x=>[...new Set(x)];
 function decode(raw,context){
  fields(raw,['schema','resources','read','feedback','ideas','mood']);
  require(SCHEMAS.includes(raw.schema),'未対応の保存形式です');
  require(object(raw.resources)&&object(raw.feedback)&&Array.isArray(raw.read)&&Array.isArray(raw.ideas)&&typeof raw.mood==='string','記録の形式が異なります');
  const s=initial();
  for(const [id,v] of Object.entries(raw.resources)){
   const seed=context.seeds.get(id);
   require(safeKey(id)&&seed,'未対応の知恵カードID：'+id);
   const paths=['beta_checks','gamma_checks'];
   fields(v,['alpha','beta','gamma'],raw.schema===SCHEMA?paths:[],id);
   require(typeof v.alpha==='boolean'&&typeof v.beta==='string'&&typeof v.gamma==='string',id+'：回答形式が異なります');
   const n={alpha:v.alpha,beta:v.beta,gamma:v.gamma,beta_checks:[],gamma_checks:[]};
   for(const f of ['beta','gamma']){
    const k=f+'_checks', valid=new Set((seed[f+'_paths']||[]).map(p=>p.id));
    if(own(v,k)){
     require(Array.isArray(v[k])&&v[k].every(x=>typeof x==='string'&&valid.has(x)),id+'：未対応の探索経路があります');
     n[k]=uniq(v[k]);
    }
   }
   s.resources[id]=n;
  }
  require(raw.read.every(n=>Number.isInteger(n)&&context.episodes.has(n)),'未対応の読了番号があります');
  s.read=uniq(raw.read).sort((a,b)=>a-b);
  // Preserve all text. Explicit old->new aliases are the only implicit ID migration.
  for(const [id,memo] of Object.entries(raw.feedback)){
   require(safeKey(id)&&typeof memo==='string','編集メモの形式が異なります');
   const alias=own(context.aliases,id)?context.aliases[id]:null;
   require(context.articles.has(id)||(alias&&context.articles.has(alias)),'未対応の記事ID：'+id);
   if(context.articles.has(id))s.feedback[id]=memo;
  }
  for(const [id,memo] of Object.entries(raw.feedback)){
   if(context.articles.has(id))continue;
   const target=context.aliases[id],prior=s.feedback[target];
   if(prior===undefined||prior==='')s.feedback[target]=memo;
   else if(prior!==memo)s.feedback[target]=prior+'\n\n【旧記事IDのメモ】\n'+memo;
  }
  s.ideas=raw.ideas.map(v=>{
   fields(v,['seeds','text'],[],'組合せ工房');
   require(typeof v.text==='string'&&Array.isArray(v.seeds)&&v.seeds.length===2&&v.seeds[0]!==v.seeds[1]&&v.seeds.every(id=>context.seeds.has(id)),'未対応の着想記録があります');
   return {seeds:[...v.seeds],text:v.text};
  });
  s.mood=raw.mood;
  return s;
 }
 function stamp(d=new Date()){
  const z=(n,len=2)=>String(n).padStart(len,'0');
  return d.getFullYear()+'-'+z(d.getMonth()+1)+'-'+z(d.getDate())+'_'+z(d.getHours())+'-'+z(d.getMinutes())+'-'+z(d.getSeconds())+'-'+z(d.getMilliseconds(),3);
 }
 const nonce=()=>typeof globalThis.crypto?.randomUUID==='function'?globalThis.crypto.randomUUID().replace(/-/g,'').slice(0,12):Math.random().toString(36).slice(2,10)+'-'+Math.random().toString(36).slice(2,8);
 const filename=(id)=>'ni-ai-reader-'+(id||stamp()+'-'+nonce())+'.json';
 function create(getStorage,context){
  let expected=null,loaded=false,blocked=false,rawRecovery=null;
  function load(){
   try{
    expected=getStorage().getItem(KEY);
    rawRecovery=expected;
    const state=expected===null?initial():decode(JSON.parse(expected),context);
    loaded=true;blocked=false;rawRecovery=null;
    return {state,error:null};
   }catch(error){loaded=true;blocked=true;return {state:initial(),error};}
  }
  function check(){
   require(loaded&&!blocked,'元の保存記録を保護中です。元の記録を出力してから復旧してください');
   require(getStorage().getItem(KEY)===expected,'別の画面で保存記録が変わりました。現在の記録をJSONで出力し、再読み込みしてください');
  }
  function write(value){
   const next=decode(value,context), text=JSON.stringify(next);
   check();
   getStorage().setItem(KEY,text); // Web Storage setItem is atomic on failure.
   expected=text;
   return next;
  }
  function makeCard(value,reason='手動セーブ'){
   const payload=decode(value,context), storage=getStorage(), created_at=new Date().toISOString();
   let id;
   do{id=stamp()+'-'+nonce()}while(storage.getItem(CARD_PREFIX+id)!==null);
   const card={schema:'ni-reader-save-card-0.1',id,created_at,reason,payload};
   const text=JSON.stringify(card);
   storage.setItem(CARD_PREFIX+id,text);
   require(storage.getItem(CARD_PREFIX+id)===text,'セーブカードの保存を確認できません');
   return card;
  }
  function listCards(){
   const storage=getStorage(),cards=[];
   for(let i=0;i<storage.length;i++){
    const k=storage.key(i);
    if(!k||!k.startsWith(CARD_PREFIX))continue;
    const id=k.slice(CARD_PREFIX.length);
    const raw=storage.getItem(k);
    if(raw===null)continue;
    try{
     const c=JSON.parse(raw);
     require(c&&c.schema==='ni-reader-save-card-0.1'&&c.id===id&&typeof c.created_at==='string'&&typeof c.reason==='string'&&object(c.payload),'セーブカードの形式が異なります');
     let error=null;try{decode(c.payload,context)}catch(e){error=e.message}
     cards.push({...c,error});
    }catch(e){cards.push({id,created_at:'',reason:'未対応のセーブカード',error:e.message,raw});}
   }
   return cards.sort((a,b)=>b.created_at.localeCompare(a.created_at)||b.id.localeCompare(a.id));
  }
  function removeCard(id){require(typeof id==='string'&&/^[\w.-]+$/.test(id),'セーブカードIDが不正です');getStorage().removeItem(CARD_PREFIX+id);}
  function replace(value,current,reason){
   const next=decode(value,context); // validate candidate before any write
   check();
   const prior=decode(current,context), priorText=JSON.stringify(prior), nextText=JSON.stringify(next);
   // A failed earlier autosave can leave live storage and the session different.
   // Keep both if the replacement would discard either; never evict older cards.
   if(expected!==null){
    const stored=decode(JSON.parse(expected),context), storedText=JSON.stringify(stored);
    if(storedText!==priorText&&storedText!==nextText)makeCard(stored,reason+'（前回保存分）');
   }
   if(priorText!==nextText&&(expected!==null||priorText!==JSON.stringify(initial())))makeCard(prior,reason);
   return write(next);
  }
  return {load,write,makeCard,listCards,removeCard,replace,rawRecovery:()=>rawRecovery,decode:v=>decode(v,context)};
 }
 return Object.freeze({KEY,CARD_PREFIX,SCHEMAS,SCHEMA,initial,decode,create,filename});
});
