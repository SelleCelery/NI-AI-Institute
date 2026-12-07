
'use strict';
(() => {
const $=id=>document.getElementById(id), baseDb=window.NI_CATALOG, edits=window.NI_EDITORIAL||{}, learning=window.NI_LEARNING;
// Human-maintained additions are separate from the editorial update files.
const baseIds=new Set(baseDb.articles.map(a=>a.id)), baseUrls=new Set(baseDb.articles.map(a=>a.url).filter(Boolean));
const manualInput=Array.isArray(window.NI_MANUAL_CATALOG?.articles)?window.NI_MANUAL_CATALOG.articles:[];
const manualAdded=[]; let manualSkipped=0;
for(const a of manualInput){
 const valid=a&&typeof a.id==='string'&&/^n[0-9a-f]{12}$/.test(a.id)&&a.url==='https://note.com/selle_celery/n/'+a.id&&typeof a.title==='string'&&a.title.trim()&&typeof a.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(a.date)&&a.source==='note';
 if(!valid||baseIds.has(a.id)||baseUrls.has(a.url)){manualSkipped++;continue;}
 baseIds.add(a.id);baseUrls.add(a.url);
 manualAdded.push({id:a.id,title:a.title,url:a.url,date:a.date,source:'note',theme:typeof a.theme==='string'&&a.theme?a.theme:'未分類・活動記録など',topics:[],axes:[],series:typeof a.series==='string'?a.series:'',series_status:a.series?'Human入力':'',short:a.short===true,source_status:'publish',classification:'手動登録・本文未評価',chapter:null,recommendation_hold:true});
}
const db={...baseDb,articles:[...baseDb.articles,...manualAdded]};
const FEEDBACK_LIMIT=4000, migratedArticleIds=new Set(Object.values(db.id_aliases||{}));
const entries=db.articles.map(a=>({...a,...(edits[a.id]||{}),importance:edits[a.id]?.importance||'U',readability:edits[a.id]?.readability||'U'}));
const byId=new Map(entries.map(a=>[a.id,a])), seeds=learning.seeds, bySeed=new Map(seeds.map(s=>[s.id,s])), story=learning.story, storyIds=new Set([...story.episodes.map(e=>e.id),story.base_id]);
const viewNames=['home','catalog','exhibits','story','notebook','settings'];
const readerStorage=window.NI_READER_STORAGE;
const el=(tag,cls,txt)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(txt!==undefined)e.textContent=txt;return e};
const append=(parent,...children)=>{parent.append(...children);return parent};
const button=(text,handler,cls='secondary')=>{let b=el('button',cls,text);b.type='button';b.addEventListener('click',handler);return b};
const link=(text,url)=>{if(!url)return el('span','quiet',text==='原文を読む ↗'?'原文URL未登録（公開予定）':text);let a=el('a','',text);a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a};
const tag=(text,cls='')=>el('span','tag '+cls,text);
const clear=e=>{e.replaceChildren();return e};
const norm=x=>String(x??'').normalize('NFKC').toLowerCase();
const counts=(arr,field)=>{let m=new Map;for(const a of arr){let v=a[field];if(v)m.set(v,(m.get(v)||0)+1)}return [...m].sort((a,b)=>b[1]-a[1]||String(a[0]).localeCompare(String(b[0]),'ja'))};
const unique=a=>[...new Set(a)];
const initial=readerStorage.initial;
const reader=readerStorage.create(()=>window.localStorage,{
 seeds:bySeed,articles:new Set(byId.keys()),episodes:new Set(story.episodes.map(e=>e.number)),aliases:db.id_aliases||{}
});
let loadedReader=reader.load(),state=loadedReader.state,persistence=!loadedReader.error;
if(loadedReader.error){
 $('storeWarning').textContent='　元の保存記録を保護中：'+loadedReader.error.message+'。新しい記録は一時的です。';
 $('recoverRaw').classList.toggle('hidden',reader.rawRecovery()===null);
}
function persist(){
 try{reader.write(state);persistence=true;$('storeWarning').textContent='';return true;}
 catch(e){persistence=false;$('storeWarning').textContent='　ブラウザに保存できません：'+e.message+'。現在の記録をJSONで出力してください。';return false;}
}
function hasRecord(r){return Boolean(r.alpha||r.beta.trim()||r.gamma.trim()||r.beta_checks?.length||r.gamma_checks?.length)}
const record=s=>state.resources[s.id]||{alpha:false,beta:'',gamma:'',beta_checks:[],gamma_checks:[]};
const checked=(r,f)=>Array.isArray(r[f+'_checks'])&&r[f+'_checks'].length>0;
const totals=()=>{let c={alpha:0,beta:0,gamma:0};for(const s of seeds){let v=record(s);if(v.alpha)c.alpha++;if(checked(v,'beta'))c.beta++;if(checked(v,'gamma'))c.gamma++}return c};
const recordCount=()=>seeds.filter(s=>hasRecord(record(s))).length;
const confirmedCount=()=>seeds.filter(s=>{let r=record(s);return r.alpha||checked(r,'beta')||checked(r,'gamma')}).length;
let currentView='home', page=0, guideFilter='', recOffset=0, lastRandom='', workspaceMode='', layer=0, articleOpen='';
const moodData=[
 {id:'soda',name:'ソーダ水',label:'面白いものに出会いたい',color:'#BEE7EC',moods:['暇'],themes:['創作・文学・物語','趣味・日用品・文化']},
 {id:'leaf',name:'若葉',label:'新しいことを考えたい',color:'#D1E9BC',moods:['課題探し'],themes:['AI・情報技術・設計','学習・教養・研究方法']},
 {id:'sunset',name:'夕焼け',label:'世の中を考えたい',color:'#F3CBB4',moods:['不満'],themes:['社会・経済・政治・制度','倫理・自由・責任・対話']},
 {id:'sand',name:'星の砂',label:'暮らし・仕事のヒント',color:'#F4DEA4',moods:['課題探し'],themes:['仕事・組織・運用','生活・身体・自己理解','社会・経済・政治・制度']},
 {id:'moon',name:'月明かり',label:'静かな文章を読みたい',color:'#DCD5EF',moods:['アンニュイ'],themes:['生活・身体・自己理解','創作・文学・物語','認識・意味・言語・履歴']},
 {id:'galaxy',name:'銀河',label:'世界の仕組みを知りたい',color:'#C8D0DE',moods:[],themes:['数理・物理・自然','形而上学・哲学・宗教','認識・意味・言語・履歴']},
 {id:'walk',name:'生成り',label:'何も決めず散歩する',color:'#FFF8EE',moods:[],themes:[]}
];
let mood=moodData.find(m=>m.id===state.mood)||moodData[6];
const titleById=id=>byId.get(id)?.title||'資料';
const guideHits=new Map;
for(const g of db.guides)for(const i of [g.id,...g.members])guideHits.set(i,(guideHits.get(i)||0)+1);
const allGuideIds=new Set(guideHits.keys());
const importanceRank={A:0,B:1,C:2,D:3,U:4}, readabilityRank={R1:0,R2:1,R3:2,R4:3,U:4};
const edited=a=>Boolean(edits[a.id]?.reading_state&&a.importance!=='U');
const seedsFor=id=>seeds.filter(s=>s.source_ids.includes(id));
function safeStorySeed(s){return !s.spoiler||($('storyEnable').checked&&($('spoilers').checked||state.read.includes(s.spoiler)))}
function show(view,{scroll=true}={}){
 if(!viewNames.includes(view))view='home';currentView=view;
 for(const n of viewNames)$('view-'+n).classList.toggle('hidden',n!==view);
 for(const b of document.querySelectorAll('.nav [data-view]')){if(b.dataset.view===(view==='story'?'exhibits':view))b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');}
 if(view==='catalog')renderResults();if(view==='notebook')renderNotebook();if(view==='story')renderStory();if(view==='settings')renderSettings();
 if(scroll)window.scrollTo({top:0,behavior:'instant'});
}
function routeCatalog(vals={},guide=''){
 for(const id of ['query','source','year','theme','seriesFilter','scope','importance','readability','axis','form'])$(id).value='';
 $('sort').value='new';guideFilter=guide;for(const [id,v] of Object.entries(vals))$(id).value=v;
 page=0;show('catalog');
}
function card(a,reason=''){
 const c=el('article','card');if(a.color&&/^#[0-9a-f]{6}$/i.test(a.color))c.style.setProperty('--card-accent',a.color);
 const meta=el('div','meta');append(meta,tag(a.source),el('span','',a.date||'日付未確認'),tag(edited(a)?'本文評価済み':'未評価',edited(a)?'edited':''));
 if(a.archive_source_status==='unknown'&&a.source_status==='publish')meta.append(tag('公開確認（Human報告）'));
 if(a.source_status==='unknown')meta.append(tag('公開状態不明','hold'));
 if(a.source_status==='scheduled')meta.append(tag('公開予定・URL未確認','hold'));
 if(a.classification==='手動登録・本文未評価')meta.append(tag('手動登録',''));
 if(a.url_check)meta.append(tag(a.url_check,''));
 if(edited(a))meta.append(tag(a.importance+' / '+a.readability,'level'));
 const h=el('h3');h.append(link(a.title,a.url));append(c,meta,h);
 if(a.summary)c.append(el('p','',a.summary));
 else c.append(el('p','quiet','紹介文は未作成。表題・索引による案内。'));
 const t=el('div','meta');if(a.series)t.append(tag(a.series+(a.series_status==='候補'?'（候補）':'')));if(a.form)t.append(tag(a.form));if(a.theme)t.append(tag(a.theme));c.append(t);
 if(a.content_note)c.append(el('p','quiet',a.content_note));
 if(a.science_note)c.append(el('p','status-warn',a.science_note.label));
 if(a.dialogue)c.append(el('p','quiet','対話の問いの履歴：'+a.dialogue.events.length+'項目'));
 if(reason)c.append(el('p','reason',reason));
 const actions=el('div','actions');actions.append(link('原文を読む ↗',a.url),button('詳細',()=>openArticle(a.id),'secondary'));
 const ss=seedsFor(a.id).filter(safeStorySeed);if(ss.length)actions.append(button('小さな問い',()=>openSeed(ss[0].id),'secondary'));
 c.append(actions);return c;
}
function renderPalette(){
 clear($('palette'));
 for(const m of moodData){let b=button('',()=>{mood=m;state.mood=m.id;recOffset=0;persist();renderPalette();renderRecommendations()},'mood');b.setAttribute('aria-pressed',String(m.id===mood.id));let sw=el('span','swatch');sw.style.background=m.color;append(b,sw,el('strong','',m.name),el('small','',m.label));$('palette').append(b)}
 const root=document.documentElement;
 root.style.setProperty('--accent',mood.color);
 // Whole-page tint, mixed with warm white for contrast. All reading surfaces stay light.
 const rgb=mood.color.slice(1).match(/.{2}/g).map(x=>parseInt(x,16));
 const tint=weight=>'rgb('+rgb.map((v,i)=>Math.round(v*weight+[255,253,247][i]*(1-weight))).join(', ')+')';
 root.style.setProperty('--paper',tint(.53));
 root.style.setProperty('--mast-paper',tint(.32));
 root.style.setProperty('--paper-line',tint(.8));
}
function recRank(a){
 let base=edited(a)?20:0;
 if(mood.themes.includes(a.theme))base+=12;
 if(mood.moods.some(m=>a.moods?.includes(m)))base+=15;
 if(a.importance==='A')base+=4;if(a.readability==='R1')base+=3;if(a.readability==='R2')base+=2;
 return base;
}
function renderRecommendations(){
 const candidates=entries.filter(a=>!a.recommendation_hold&&!storyIds.has(a.id)&&a.source_status==='publish');
 let pool=candidates.filter(a=>edited(a)&&(mood.id==='walk'||mood.moods.some(m=>a.moods?.includes(m))||mood.themes.includes(a.theme)));
 let fallback=candidates.filter(a=>!edited(a)&&mood.themes.includes(a.theme));
 pool.sort((a,b)=>recRank(b)-recRank(a)||String(b.date).localeCompare(String(a.date)));
 fallback.sort((a,b)=> (guideHits.get(b.id)||0)-(guideHits.get(a.id)||0)||String(b.date).localeCompare(String(a.date)));
 let available=[...pool,...fallback.slice(0,20)];
 if(available.length<3)available=unique([...available,...candidates.filter(edited),...candidates.slice(0,8)]);
 const chosen=[];for(let i=0;i<Math.min(3,available.length);i++)chosen.push(available[(recOffset+i)%available.length]);
 $('recTitle').textContent=mood.id==='walk'?'今日のおすすめ':mood.name+'のおすすめ';
 $('recHint').textContent='編集済み記事を優先。該当が少ない色では、索引からの候補も混ぜています。色は心理診断ではありません。';
 clear($('recommendations'));for(const a of chosen)$('recommendations').append(card(a,edited(a)?(mood.moods.some(m=>a.moods?.includes(m))?'この気分に合う編集済み記事':mood.themes.includes(a.theme)?'選んだ主題に近い記事':'編集部のおすすめ候補'):'主題が近い索引候補（本文未評価）'));
}
function renderThemes(){clear($('themes'));for(const [t,n] of counts(entries,'theme')){let b=button('',()=>routeCatalog({theme:t}),'');append(b,el('span','',t),el('b','',n+'件'));$('themes').append(b)}}
function fillSelect(id,values,blank='すべて'){
 const select=clear($(id));select.append(new Option(blank,''));for(const v of values){const [value,label]=Array.isArray(v)?v:[v,v];select.append(new Option(label,value))}
}
function populateFilters(){
 fillSelect('source',counts(entries,'source').map(([t,n])=>[t,t+'（'+n+'）']));
 fillSelect('year',unique(entries.map(a=>a.date?a.date.slice(0,4):'不明')).sort((a,b)=>b.localeCompare(a)));
 fillSelect('theme',counts(entries,'theme').map(([t,n])=>[t,t+'（'+n+'）']));
 fillSelect('seriesFilter',counts(entries,'series').map(([t,n])=>[t,t+'（'+n+'）']));
 fillSelect('importance',[['A','A：発見'],['B','B：理解'],['C','C：参考'],['D','D：随想'],['U','U：未評価']]);
 fillSelect('readability',[['R1','R1：入口'],['R2','R2：一般'],['R3','R3：専門'],['R4','R4：研究'],['U','U：未評価']]);
 fillSelect('axis',['主','境界','客']);fillSelect('form',counts(entries,'form').map(([t,n])=>[t,t+'（'+n+'）']));
}
function filtered(){
 const terms=norm($('query').value).trim().split(/\s+/).filter(Boolean), source=$('source').value, year=$('year').value, theme=$('theme').value, series=$('seriesFilter').value, scope=$('scope').value, imp=$('importance').value, read=$('readability').value, ax=$('axis').value, form=$('form').value;
 let members=guideFilter?new Set([guideFilter,...([...db.guides,...db.hubs].find(x=>x.id===guideFilter)?.members||[])]):null;
 let result=entries.filter(a=>{
  if(source&&a.source!==source||year&&(a.date?a.date.slice(0,4):'不明')!==year||theme&&a.theme!==theme||series&&a.series!==series||imp&&a.importance!==imp||read&&a.readability!==read||ax&&!a.axes.includes(ax)||form&&a.form!==form||members&&!members.has(a.id))return false;
  if(scope==='edited'&&!edited(a)||scope==='short'&&!a.short||scope==='guide'&&!allGuideIds.has(a.id)||scope==='research'&&!/研究|仮説/.test(a.form||a.title))return false;
  if(scope==='dialogue'&&!a.dialogue||scope==='science'&&!a.science_note)return false;
  const hay=norm([a.title,a.theme,a.source,a.date,a.series,a.summary,a.form,...(a.topics||[]),...(a.audience||[]),...(a.dialogue?.models||[]),...(a.dialogue?.events||[]).map(e=>e.summary+' '+e.change),...(a.science_note?.terms||[]).map(t=>t.term)].join(' '));
  return terms.every(t=>hay.includes(t))
 });
 const sort=$('sort').value;
 const latest=(a,b)=>String(b.date||'').localeCompare(String(a.date||''))||a.title.localeCompare(b.title,'ja');
 result.sort((a,b)=>{
  if(sort==='old')return String(a.date||'9999').localeCompare(String(b.date||'9999'))||a.title.localeCompare(b.title,'ja');
  if(sort==='importance')return importanceRank[a.importance]-importanceRank[b.importance]||latest(a,b);
  if(sort==='readability')return readabilityRank[a.readability]-readabilityRank[b.readability]||latest(a,b);
  if(sort==='guide')return (guideHits.get(b.id)||0)-(guideHits.get(a.id)||0)||latest(a,b);
  if(sort==='series')return String(a.series||'').localeCompare(String(b.series||''),'ja')||(a.chapter||99)-(b.chapter||99)||String(a.date||'').localeCompare(String(b.date||''));
  return latest(a,b)
 });return result;
}
function renderResults(){
 let result=filtered(), size=24, pages=Math.max(1,Math.ceil(result.length/size));page=Math.min(Math.max(page,0),pages-1);
 clear($('results'));$('count').textContent=(guideFilter?'案内記事からの参照 · ':'')+result.length.toLocaleString()+' 件';
 if(!result.length)$('results').append(el('div','empty','該当する資料がありません。検索条件を減らしてみてください。'));
 for(const a of result.slice(page*size,page*size+size))$('results').append(card(a));
 $('pageInfo').textContent=(page+1)+' / '+pages;$('prev').disabled=page===0;$('next').disabled=page>=pages-1;
}
function renderExhibits(){
 clear($('seriesCards'));for(const [name,num] of counts(entries,'series')){
  const c=el('div','card');c.append(el('h3','',name),el('p','quiet',num+'件 · '+(name===story.title?'全10話＋拠点記事':'索引・本文に基づく所属候補を含む')));
  c.append(button('シリーズを見る',()=>name===story.title?show('story'):routeCatalog({seriesFilter:name,sort:'series'}),'secondary'));$('seriesCards').append(c)
 }
 for(const [target,list] of [[$('guides'),db.guides],[$('hubs'),db.hubs]]){
  clear(target);for(const g of list){let a=byId.get(g.id);if(!a)continue;let c=el('article','card');c.append(tag(a.source),append(el('h3'),link(a.title,a.url)),el('p','quiet','索引内リンク '+g.members.length+' 件'),button('関連資料を探す',()=>routeCatalog({sort:'guide'},g.id)));target.append(c)}
 }
}
function randomArticle(){
 let pool=entries.filter(a=>!a.recommendation_hold&&a.short&&a.source_status==='publish'&&!storyIds.has(a.id)&&a.id!==lastRandom);if(!pool.length)pool=entries.filter(a=>!a.recommendation_hold&&edited(a)&&a.source_status==='publish'&&!storyIds.has(a.id)&&a.id!==lastRandom);
 if(!pool.length)return;let a=pool[Math.floor(Math.random()*pool.length)];lastRandom=a.id;
 clear($('randomResult')).append(card(a,'偶然の一篇 · '+(edited(a)?'本文評価済み':'短文候補・本文未評価')));$('randomResult').classList.remove('hidden');
}
const dlg=$('detailDialog'), detail=$('detailContent'), backDetailBtn=$('backDetail');
// Keep the previous DOM intact: selections, draft text, open details and feedback are not rebuilt.
let detailKey='', detailTrail=[];
function updateDetailBack(){backDetailBtn.classList.toggle('hidden',detailTrail.length===0);}
function clearDetailTrail(){detailTrail=[];detailKey='';updateDetailBack();}
function enterDetail(key){if(!dlg.open)clearDetailTrail();detailKey=key;}
function restoreDetail(frame){
 detail.replaceChildren(...frame.nodes);detailKey=frame.key;updateDetailBack();
 if(frame.focus&&detail.contains(frame.focus))frame.focus.focus({preventScroll:true});
 dlg.scrollTo({top:frame.scroll,behavior:'instant'});
}
function backDetail(){
 const frame=detailTrail.pop();if(frame)restoreDetail(frame);
}
function followDetail(key,render){
 if(!dlg.open){render();return}
 if(key===detailKey)return;
 // A connection to an ancestor returns to that existing view rather than creating a loop.
 const ancestor=detailTrail.findIndex(f=>f.key===key);
 if(ancestor>=0){const frame=detailTrail[ancestor];detailTrail=detailTrail.slice(0,ancestor);restoreDetail(frame);return;}
 detailTrail.push({key:detailKey,nodes:[...detail.childNodes],scroll:dlg.scrollTop,focus:document.activeElement});
 render();updateDetailBack();
}
backDetailBtn.onclick=backDetail;
dlg.addEventListener('close',()=>{if(!dlg.open)clearDetailTrail()});
function openDialog(){if(!dlg.open)dlg.showModal();dlg.scrollTo({top:0,behavior:'instant'});updateDetailBack();}
function heading(title){const h=el('h2','',title);h.id='detailTitle';return h;}
function listP(parent,label,value){if(!value||Array.isArray(value)&&!value.length)return;let p=el('p');p.append(el('strong','',label+'：'),document.createTextNode(Array.isArray(value)?value.join('・'):value));parent.append(p)}
function addRelated(parent,ids,head='関連する資料'){
 const xs=unique(ids).map(i=>byId.get(i)).filter(Boolean);if(!xs.length)return;
 let box=el('div','info-box');box.append(el('h3','',head));for(const a of xs){let line=el('p');line.append(link(a.title,a.url),document.createTextNode('　'),button('詳細',()=>followDetail('article:'+a.id,()=>openArticle(a.id)),'small-btn'));box.append(line)}parent.append(box)
}
function renderScienceNote(parent,note){
 const box=el('section','info-box');
 box.append(el('h3','status-warn',note.label),el('p','',note.summary));
 const d=el('details');d.append(el('summary','','用語の使い方・接続条件'));
 for(const t of note.terms||[]){const row=el('div','record-row');row.append(el('strong','',t.term));listP(row,'記事での使い方',t.use);listP(row,'注意',t.caution);d.append(row)}
 listP(d,'必要な照合・検証',note.conditions);d.append(el('p','quiet',note.status));box.append(d);parent.append(box);
}
function renderDialogue(parent,dialogue){
 const box=el('details','info-box');
 box.append(el('summary','','対話の問いの履歴（'+dialogue.events.length+'項目）'),el('p','',dialogue.overview));
 listP(box,'収録モデル・役割',dialogue.models);listP(box,'収録範囲',dialogue.coverage);
 box.append(el('p','quiet','保存原文に基づく編集要約。原プロンプトの逐語記録ではありません。AI応答の中継や原文のない依頼は区別します。'));
 const list=el('ol');
 for(const event of dialogue.events){const li=el('li','record-row');li.append(el('div','meta',event.kind),el('p','',event.summary));listP(li,'問いの変化',event.change);listP(li,'原文照合位置',event.source?.anchor);listP(li,'照合の手掛かり',event.source?.locator);list.append(li)}
 box.append(list);
 const t=el('textarea','answer-box');t.readOnly=true;t.setAttribute('aria-label','対話履歴の要約');
 t.value=dialogue.events.map(e=>e.order+'. '+e.kind+'\n'+e.summary+'\n問いの変化：'+e.change).join('\n\n');
 const d=el('details');d.append(el('summary','','要約をコピーする（手動）'),t,button('要約を選択',()=>{t.focus();t.select()},'small-btn'));box.append(d);parent.append(box)
}
function openArticle(id){
 const a=byId.get(id);if(!a)return;enterDetail('article:'+id);articleOpen=id;clear(detail);
 const meta=el('div','meta');meta.append(tag(a.source),tag(edited(a)?'本文評価済み':'未評価',edited(a)?'edited':''),tag(a.importance+' / '+a.readability,'level'));
 detail.append(meta,heading(a.title),el('p','quiet',a.date||'日付未確認'),link('原文を読む ↗',a.url));
 if(a.summary)detail.append(el('p','',a.summary));else detail.append(el('p','quiet','紹介文は未作成です。'));
 if(a.content_note)detail.append(el('p','status-warn',a.content_note));
 listP(detail,'主題',a.theme);listP(detail,'表現形式',a.form);listP(detail,'主張の位置',a.claim_status);listP(detail,'想定読者',a.audience);listP(detail,'話題',a.topics);listP(detail,'座標',a.axes);listP(detail,'座標保留（Human）',a.axis_pending);listP(detail,'ムード',a.moods);listP(detail,'分類',a.classification);listP(detail,'公開状態の確認',a.url_check);listP(detail,'読解状態',a.reading_state||'索引のみ・本文未評価');listP(detail,'シリーズ',a.series);listP(detail,'表現上の工夫',a.craft);
 detail.append(el('p','quiet','索引は保存時の公開状態と著者による確認をもとに整備しています。現時点の全リンクは未照合です。重要度は記事の正しさや学術評価を示しません。'));
 if(a.science_note)renderScienceNote(detail,a.science_note);
 if(a.dialogue)renderDialogue(detail,a.dialogue);
 if(a.related_ids?.length)addRelated(detail,a.related_ids,'関連資料（編集上の接続・原文リンクとは限らない）');
 const ss=seedsFor(id);if(ss.length){const box=el('div','info-box');box.append(el('h3','','持ち帰れる視点'));for(const s of ss){if(!safeStorySeed(s)){box.append(el('p','quiet','作品の内容を含む問いがあります。展示室で該当話を確認してから開けます。'));continue}box.append(button(s.title,()=>followDetail('seed:'+s.id,()=>openSeed(s.id))))}detail.append(box)}
 if(storyIds.has(id))detail.append(button('特設展示へ',()=>{dlg.close();show('story')}));
 let prompt=el('details','info-box');prompt.append(el('summary','','AIに聞くための問い（手動）'),el('p','quiet','ここではAIに送信しません。必要なら下の文をコピーし、公開原文を添えてお使いください。'));
 let q=el('textarea','answer-box');q.readOnly=true;q.value='次の記事について、記事の主張とあなたの解釈を区別し、一般読者向けに説明してください。別の見方や反例も一つ提示し、資料にないことを断定しないでください。\n'+a.title+'\n'+(a.url||'原文URL未登録。私が提示できる本文だけを使用してください。');
 if(a.science_note)q.value+='\n編集注記：'+a.science_note.summary+'\n標準的な定義・明示的な比喩・独自定義・物理対応仮説を区別し、必要な導出・観測条件を検討してください。';
 prompt.append(q);detail.append(prompt);
 let feedback=el('details','info-box');feedback.append(el('summary','','編集への物言い'),el('p','quiet','分類・重要度・シリーズ・説明・必要な追加データなど、気になった点だけ残せます。'));
 let ta=el('textarea');ta.value=state.feedback[id]||'';ta.maxLength=Math.max(migratedArticleIds.has(id)?8200:FEEDBACK_LIMIT,ta.value.length);ta.placeholder='例：創作でもある。シリーズの順番が違う。';let msg=el('p','quiet');feedback.append(ta,button('編集メモを記録',()=>{let v=ta.value.trim();if(v)state.feedback[id]=v;else delete state.feedback[id];msg.textContent=persist()?'記録しました（外部送信なし）':'一時記録です。JSONで出力してください。';}),msg);detail.append(feedback);
 openDialog();
}
function updateResource(s,field,val){
 let r={...record(s),[field]:val};if(hasRecord(r))state.resources[s.id]=r;else delete state.resources[s.id];
 persist();updateHeader();if(currentView==='notebook')renderNotebook();
}
function makePathPrompt(s,field,p){
 const branch=field==='beta';
 const prompt=[
  'あなたは私の思考を手伝う相手です。次の記事由来の視点を用いて、短く対話してください。',
  'これは学習用の編集カードで、著者への同意や、作者の理論の正しさを求めるものではありません。',
  'α（出発点）：'+s.seed,
  '保持する前提：'+s.premise,
  '限界：'+s.limit,
  ...(s.science_note?['科学用語の境界：'+s.science_note.summary,'標準的定義、比喩、独自定義、物理対応仮説を区別し、成立条件を確認してください。']:[]),
  '選んだ経路：'+p.label,
  '場面・接続先：'+p.context,
  (branch?'追加の前提：':'別経路のα′候補：')+p.added,
  branch?'【β】元のαを維持し、追加前提・関係・操作を使って、どんな新しい結論や具体的な使い方に伸ばせるか考えてください。追加した前提を明示し、元のαだけから導いたことと区別してください。':
  '【γ】元のα（またはその束）を別体系へ持ち込み、接続先のα′と関係の対応を試してください。対応する点、対応しない点、必要な追加仮定を分け、同一機構とは断定しないでください。',
  '比較・展開の候補：'+p.explanation,
  '検討すべき限界：'+p.limit,
  '成立するかを私と考え、成立・条件付き・未判定・不成立を分けてください。分からないことを補完して確定しないでください。まず一つの具体例と一つの確認質問を出してください。',
  '出典（元記事の内容が必要なら確認できる範囲で参照）：'+s.source_ids.map(i=>{const a=byId.get(i);return a?a.title+' '+(a.url||'（原文URL未登録・公開予定稿）'):i}).join('、'),
  '私が異議や別案を出したら、その理由を検討してください。個人的な事情の開示は求めず、架空の例でも考えられるようにしてください。'
 ];
 return prompt.join('\n');
}
function renderPathTask(s,field){
 const branch=field==='beta', label=branch?'β　αから先へ伸ばす':'γ　別の体系と橋をかける';
 const box=el('div','info-box path-task');
 box.id='task-'+field;box.append(el('h3','',label),el('p','quiet',branch?'αの前提を保ったまま、条件・関係・操作を追加して、新しい結論や使い方を考える。':'別の経路で得たα′や別体系の前提に触れ、対応・相違・成立条件を考える。'));
 const paths=s[field+'_paths']||[];
 if(!paths.length){box.append(el('p','quiet','この種の選択問題は未作成です。'));return box;}
 const selector=el('select');selector.setAttribute('aria-label',branch?'βの展開先':'γの接続先');
 for(const p of paths)selector.append(new Option(p.label,p.id));
 const previous=record(s)[field+'_checks']||[];
 if(previous.length&&paths.some(p=>p.id===previous[0]))selector.value=previous[0];
 const lab=el('label','path-label');lab.append(document.createTextNode(branch?'どの場面で使ってみる？':'どの分野へ持っていく？'),selector);box.append(lab);
 const panel=el('div','path-body');box.append(panel);
 const note=el('textarea');note.maxLength=4000;note.value=record(s)[field];note.placeholder='考えたこと・異議・未解決点。架空の例でも構いません。';
 const memo=el('details','path-memo');memo.append(el('summary','','自分の考えを残す（任意・採点外）'),note);
 const memoMsg=el('p','quiet');memoMsg.setAttribute('role','status');
 memo.append(button('メモを保存・更新',()=>{updateResource(s,field,note.value.trim());memoMsg.textContent=note.value.trim()?'メモを保存しました。ゲージは増えません。':'メモを取り消しました。'}),memoMsg);
 if(note.value)memo.open=true;
 function render(){
  clear(panel);
  const p=paths.find(x=>x.id===selector.value)||paths[0];
  panel.append(el('p','',p.context));
  listP(panel,branch?'追加前提':'接続先のα′',p.added);
  if(!branch&&p.target_seed_id&&bySeed.has(p.target_seed_id)&&safeStorySeed(bySeed.get(p.target_seed_id))){
   const other=bySeed.get(p.target_seed_id);
   panel.append(el('p','quiet','接続する別の知恵カード：'+other.title),button('接続先の種を読む',()=>followDetail('seed:'+other.id,()=>openSeed(other.id)),'small-btn'));
  }
  panel.append(el('p','path-question',p.question));
  const choices=el('div','path-choices'), result=el('p','quiet'), suggestion=el('div','path-suggestion hidden');
  result.setAttribute('aria-live','polite');
  const promptBox=el('details','path-prompt');
  const promptSummary=el('summary','','AIと続きを考える（プロンプト）');
  promptBox.append(promptSummary);
  function refreshPrompt(){
   const unlocked=record(s).alpha||checked(record(s),field)||$('tryAll').checked;
   const open=promptBox.open;clear(promptBox);promptBox.append(promptSummary);
   if(!unlocked){promptBox.append(el('p','quiet','αまたはこの軸の選択問題を確認すると、対話用プロンプトが開きます。知恵帳の「解放条件なしで試す」でも利用できます。'));promptBox.open=open;return}
   promptBox.append(el('p','quiet','選んだ経路用の質問文です。ご自身のAIへコピーして対話できます。自動送信・自動採点・API接続はありません。'));
   const q=el('textarea','prompt-text');q.readOnly=true;q.value=makePathPrompt(s,field,p);q.setAttribute('aria-label',label+'の対話用プロンプト');
   const msg=el('p','quiet');msg.setAttribute('role','status');
   promptBox.append(q,button('質問文をコピー',async()=>{
    q.focus();q.select();
    try{if(!navigator.clipboard||!navigator.clipboard.writeText)throw Error('clipboard');await navigator.clipboard.writeText(q.value);msg.textContent='コピーしました。'}
    catch(e){msg.textContent='質問文を選択しました。Ctrl+C またはコピー操作で持ち出してください。'}
   }),msg);promptBox.open=open;
  }
  function reveal(){
   clear(suggestion);suggestion.classList.remove('hidden');
   suggestion.append(el('strong','','編集AIの事前提案（対話ではありません）'),el('p','',p.explanation));
   listP(suggestion,'成立条件・残る差',p.limit);
   suggestion.append(el('p','quiet',branch?'この展開が実際に成立するかは場面の条件によります。':'接続の候補です。同じ機構であると実証したわけではありません。'));
  }
  for(const [i,t] of p.options.entries()){
   const b=button(t,()=>{
    for(const k of choices.children)k.classList.remove('correct','wrong');
    if(i===p.correct){
     b.classList.add('correct');
     const ids=unique([...(record(s)[field+'_checks']||[]),p.id]);
     updateResource(s,field+'_checks',ids);
     result.className='status-ok';result.textContent='この経路の選択問題を確認しました。'+(branch?'追加前提からの展開':'対応と相違の確認')+'です。自由記述の理解は未評価です。';
     reveal();refreshPrompt();
    }else{
     b.classList.add('wrong');result.className='status-warn';
     result.textContent=branch?'もう一度。元のαを保ち、追加前提と成立条件を考えてみましょう。':'もう一度。似ていることと同一であることを分け、接続先の前提も残しましょう。';
    }
   },'choice');choices.append(b);
  }
  if((record(s)[field+'_checks']||[]).includes(p.id)){result.className='status-ok';result.textContent='この経路は選択問題で確認済みです。再回答してもゲージは増えません。';choices.children[p.correct].classList.add('correct');reveal()}
  else result.textContent='選択問題で、この経路での考え方を確認しましょう。';
  panel.append(choices,result,suggestion,promptBox);refreshPrompt();
  // Let passing alpha update prompt access without clearing task choices or notes.
  box.refreshPrompt=refreshPrompt;
 }
 selector.addEventListener('change',render);render();box.append(memo);return box;
}
function openSeed(id,focusField=''){
 const s=bySeed.get(id);if(!s||!safeStorySeed(s))return;
 enterDetail('seed:'+id);clear(detail);let meta=el('div','meta');meta.append(tag('読者用の種'),tag('試作課題','level'));detail.append(meta,heading(s.title),el('p','',s.seed));
 listP(detail,'前提',s.premise);listP(detail,'限界',s.limit);if(s.science_note)renderScienceNote(detail,s.science_note);addRelated(detail,s.source_ids,'出典');
 let alpha=el('div','info-box');alpha.append(el('h3','','α　視点をつかむ'),el('p','',s.alpha.question));let result=el('p','quiet',record(s).alpha?'選択問題で確認済みの種です。何度答えても増えません。':'一つ選んでみましょう。');result.setAttribute('aria-live','polite');let choices=el('div');
 const tasks=['beta','gamma'].map(f=>renderPathTask(s,f));
 s.alpha.options.forEach((t,i)=>{let b=button(t,()=>{for(const k of choices.children)k.classList.remove('correct','wrong');if(i===s.alpha.correct){b.classList.add('correct');updateResource(s,'alpha',true);result.textContent='確認できました。'+s.alpha.explanation;result.className='status-ok';for(const task of tasks)task.refreshPrompt?.()}else{b.classList.add('wrong');result.textContent='もう一度考えてみましょう。'+s.alpha.explanation;result.className='status-warn'}},'choice');choices.append(b)});
 if(record(s).alpha)choices.children[s.alpha.correct].classList.add('correct');
 alpha.append(choices,result);detail.append(alpha,...tasks);
 addRelated(detail,s.related,'別の分野へ');
 openDialog();
 if(['beta','gamma'].includes(focusField))$('task-'+focusField)?.scrollIntoView({block:'start'});
}
function updateHeader(){$('navCount').textContent=recordCount()}
function renderGauges(){
 const c=totals();clear($('gauges'));
 for(const [k,label,color] of [['alpha','α　理解確認','#79af91'],['beta','β　展開確認','#81b9ca'],['gamma','γ　接続確認','#ac9bcb']]){
  const g=el('div','gauge'), cap=el('div','gauge-caption'), bar=el('progress');cap.append(el('strong','',label),el('span','',c[k]+' / '+seeds.length));bar.max=seeds.length;bar.value=c[k];bar.setAttribute('aria-label',label);bar.style.setProperty('--bar',color);g.append(cap,bar);$('gauges').append(g)
 }updateHeader()
}
function seedCard(s){
 const c=el('article','card');let v=record(s);
 const status=el('div','meta');status.append(tag(v.alpha?'α 確認':'α 未確認',v.alpha?'edited':''));if(checked(v,'beta'))status.append(tag('β 確認','edited'));if(checked(v,'gamma'))status.append(tag('γ 確認','edited'));c.append(status,el('h3','',s.title),el('p','',s.seed),el('p','quiet',titleById(s.source_ids[0])));
 if(s.science_note)c.append(el('p','status-warn',s.science_note.label));
 c.append(button('問いを開く',()=>openSeed(s.id),'secondary'));return c
}
function renderNotebook(){
 renderSaveCards();renderGauges();const eligible=seeds.filter(safeStorySeed);clear($('seedCards'));for(const s of eligible)$('seedCards').append(seedCard(s));$('seedCount').textContent=eligible.length+'個の問い'+(eligible.length<seeds.length?'（作品の先の内容を含む種は非表示）':'');
 let saved=clear($('savedList')), n=0;
 for(const s of seeds){const r=record(s);if(!hasRecord(r))continue;n++;const row=el('div','record-row');row.append(el('strong','',safeStorySeed(s)?s.title:'連載の記録（先の内容を含む）'));if(!safeStorySeed(s)){row.append(el('p','quiet','展示室で内容を了承すると確認できます。'));saved.append(row);continue}let m=el('div','meta');if(r.alpha)m.append(tag('α 確認','edited'));for(const [field,letter] of [['beta','β'],['gamma','γ']]){if(checked(r,field))m.append(tag(letter+' 選択確認 '+r[field+'_checks'].length+'経路','edited'));if(r[field].trim())m.append(tag(letter+' メモ（採点外）'))}row.append(m);for(const [f,letter] of [['beta','β'],['gamma','γ']]){const done=(s[f+'_paths']||[]).filter(p=>(r[f+'_checks']||[]).includes(p.id));if(done.length)row.append(el('p','quiet',letter+' 確認した経路：'+done.map(p=>p.label).join('・')));if(r[f])row.append(el('p','answer-box',letter+' メモ：'+r[f]))}row.append(button('見直す',()=>openSeed(s.id),'small-btn'),button('この種の記録を削除',()=>{if(confirm('この種の記録を削除しますか？')){delete state.resources[s.id];persist();renderNotebook()}},'small-btn'));saved.append(row)}
 if(!n)saved.append(el('p','quiet','まだ記録はありません。気になる問いを一つ開いてみましょう。'));
 for(let i=0;i<state.ideas.length;i++){let x=state.ideas[i],row=el('div','record-row');row.append(el('strong','','組合せ工房の着想'),el('p','answer-box',x.text),button('削除',()=>{if(confirm('この着想を削除しますか？')){state.ideas.splice(i,1);persist();renderNotebook()}},'small-btn'));saved.append(row)}
 renderUnlocks()
}
function renderUnlocks(){
 let c=totals(), allow=$('tryAll').checked;
 const modes=[
 ['lab','概念の実験室','βの選択確認を1個','種を選び、追加前提から展開する',c.beta>=1],
 ['paths','異分野への小径','γの選択確認を1個','別経路のα′と比較し、対話の問いを作る',c.gamma>=1],
 ['workshop','組合せ工房','異なる種を2個確認','二つの視点から新しい着想を記録する',confirmedCount()>=2]
 ];
 clear($('unlocks'));for(const [id,name,condition,desc,ok] of modes){const b=button('',()=>renderWorkspace(id),'quick '+(ok||allow?'':'locked'));b.disabled=!(ok||allow);append(b,el('small','',ok?'解放済み':allow?'体験中':'未解放 · '+condition),el('strong','',name),el('small','',desc));$('unlocks').append(b)}
 if(workspaceMode&&!modes.some(x=>x[0]===workspaceMode&&(x[4]||allow))){workspaceMode='';$('workspace').classList.add('hidden')}
}
function renderWorkspace(mode){
 workspaceMode=mode;const box=clear($('workspace'));box.classList.remove('hidden');
 const choices=seeds.filter(safeStorySeed);
 let label={lab:'概念の実験室',paths:'異分野への小径',workshop:'組合せ工房'}[mode];box.append(el('h2','',label));
 if(mode==='workshop'){
  const s1=el('select'),s2=el('select');for(const s of choices){s1.append(new Option(s.title,s.id));s2.append(new Option(s.title,s.id))}if(choices.length>1)s2.selectedIndex=1;let row=el('div','action-row');row.append(append(el('label'),document.createTextNode('種 1：'),s1),append(el('label'),document.createTextNode('種 2：'),s2));box.append(row);
  let desc=el('p','quiet'),ta=el('textarea');ta.maxLength=4000;ta.placeholder='この二つを組み合わせると、どんな問いや方法が生まれるだろう。';let msg=el('p','quiet');
  function refresh(){desc.textContent=bySeed.get(s1.value).seed+' ／ '+bySeed.get(s2.value).seed}
  s1.onchange=refresh;s2.onchange=refresh;refresh();box.append(desc,ta,button('着想を記録',()=>{let text=ta.value.trim();if(s1.value===s2.value||!text){msg.textContent='異なる二つの種と着想を入力してください。';return}if(state.ideas.length>=100){msg.textContent='記録上限に達しました。不要な記録を削除してください。';return}if(state.ideas.some(x=>x.text===text&&[...x.seeds].sort().join() === [s1.value,s2.value].sort().join())){msg.textContent='同じ着想がすでにあります。';return}state.ideas.push({seeds:[s1.value,s2.value],text});const saved=persist();renderNotebook();msg.textContent=saved?'着想を記録しました。':'一時記録です。JSONで出力してください。';ta.value=''}),msg);
 }else{
  let s=el('select');for(const v of choices)s.append(new Option(v.title,v.id));let lbl=el('label');lbl.append(document.createTextNode('視点を選ぶ：'),s);box.append(lbl);let body=el('div');box.append(body);function refresh(){clear(body);let v=bySeed.get(s.value);body.append(el('p','',v.seed));if(mode==='lab')body.append(el('p','',v.beta),button('展開先を選んで考える',()=>openSeed(v.id,'beta')));else{body.append(el('p','',v.gamma),button('接続先を選んで考える',()=>openSeed(v.id,'gamma')));addRelated(body,v.related,'この視点から向かう記事（編集提案）')}}s.onchange=refresh;refresh()
 }box.append(button('閉じる',()=>{workspaceMode='';box.classList.add('hidden')},'subtle'));box.scrollIntoView({block:'nearest'})
}
function maxLayer(){return $('spoilers').checked?10:Math.max(0,...state.read)}
function renderStory(){
 const visible=$('storyEnable').checked;$('storyBody').classList.toggle('hidden',!visible);if(!visible)return;
 $('storyProgress').textContent=state.read.length+' / 10話　読了の自己記録';
 clear($('chapters'));
 for(const e of story.episodes){let a=byId.get(e.id),row=el('div','chapter'),left=el('div');left.append(el('small','quiet','Layer '+String(e.number).padStart(2,'0')),el('br'),link(a.title,a.url));let chk=el('input');chk.type='checkbox';chk.checked=state.read.includes(e.number);let label=el('label','check');label.append(chk,document.createTextNode('読了'));chk.addEventListener('change',()=>{state.read=chk.checked?unique([...state.read,e.number]).sort((a,b)=>a-b):state.read.filter(n=>n!==e.number);layer=chk.checked?e.number:Math.min(layer,maxLayer());persist();renderStory()});row.append(left,label);$('chapters').append(row)}
 const allowed=maxLayer();layer=Math.min(layer,allowed);if(!layer&&allowed)layer=allowed;let select=clear($('layerSelect'));select.append(new Option('00：未読','0'));for(let n=1;n<=allowed;n++){if(!$('spoilers').checked&&!state.read.includes(n))continue;select.append(new Option(String(n).padStart(2,'0')+'：'+story.episodes[n-1].title,String(n)))}if(!Array.from(select.options).some(o=>Number(o.value)===layer))layer=allowed;select.value=String(layer);renderLayer();
}
function renderLayer(){
 $('layerTitle').textContent='Layer '+String(layer).padStart(2,'0');const diff=clear($('diffView'));$('activeLink').classList.add('hidden');clear($('activeLink'));clear($('storySeeds'));
 if(!layer){$('branch').textContent='branch: reader/local';diff.append(el('p','','最初の話を読んで、読了を記録すると定義の変化が現れます。'));return;}
 const e=story.episodes[layer-1];$('branch').textContent='branch: '+e.branch;const b=el('div','diff');b.append(el('strong','',e.concept),el('div','minus','− '+e.before),el('div','plus','＋ '+e.after),el('p','quiet',e.note));diff.append(b);
 for(const s of seeds.filter(s=>s.spoiler===layer&&safeStorySeed(s)))$('storySeeds').append(button('この話の問いを開く',()=>openSeed(s.id)));
}
function renderSettings(){
 let diag=clear($('diagnostics'));diag.append(el('h2','','編集データの現在地'),el('p','quiet','収蔵索引と編集データの整備状況です。未評価の記事も含みます。'),el('p','quiet','手動追加入力：'+manualAdded.length+'件を表示、'+manualSkipped+'件を重複または形式不適合で除外。本体に同一IDがある場合は本体を優先します。'));
 let table=el('table','data-table'),head=el('thead'),hr=el('tr');for(const v of ['媒体','索引','本文評価済み'])hr.append(el('th','',v));head.append(hr);table.append(head);let tb=el('tbody');for(const [src,n] of counts(entries,'source')){let row=el('tr');for(const v of [src,n,entries.filter(a=>a.source===src&&edited(a)).length])row.append(el('td','',String(v)));tb.append(row)}table.append(tb);diag.append(table);
 let grid=el('table','data-table');let tr=el('tr');tr.append(el('th','','項目'),el('th','','あり / 全件'));grid.append(tr);
 const data=[['本文評価',entries.filter(edited).length],['紹介文',entries.filter(a=>a.summary).length],['表現形式',entries.filter(a=>a.form).length],['読者層',entries.filter(a=>a.audience?.length).length],['色・ムード',entries.filter(a=>a.color&&a.moods?.length).length],['シリーズ所属（候補含む）',entries.filter(a=>a.series).length],['知恵カード出典',new Set(seeds.flatMap(s=>s.source_ids)).size],['対話の問いの履歴',entries.filter(a=>a.dialogue).length],['科学用語の境界注記',entries.filter(a=>a.science_note).length]];
 for(const [label,n] of data){let row=el('tr');row.append(el('td','',label),el('td','',n+' / '+entries.length));grid.append(row)}diag.append(el('h3','','次の精読で補う項目'),grid,el('p','quiet','読書体験の確認用に、推薦理由・獲得候補・課題・異分野接続・表現上の工夫を試験的に付与しています。全件への適用はまだ行っていません。'),el('h3','','読者用カードの展開・接続'),el('p','',seeds.length+'種 / β経路 '+seeds.reduce((n,s)=>n+(s.beta_paths||[]).length,0)+'件 / γ経路 '+seeds.reduce((n,s)=>n+(s.gamma_paths||[]).length,0)+'件'),el('p','quiet','次の精読では、保持するα、βの追加前提・使い方・失敗条件、γの別経路のα′・対応・不一致、確認問題の根拠を拾う。経路は編集提案であり、分野間の同一性を確認したものではない。'));
 let f=clear($('feedbackList'));for(const [id,text] of Object.entries(state.feedback)){let row=el('div','record-row');row.append(el('strong','',titleById(id)),el('p','answer-box',text),button('詳細・修正',()=>openArticle(id),'small-btn'));f.append(row)}if(!Object.keys(state.feedback).length)f.append(el('p','quiet','編集メモはまだありません。'))
}
function downloadRaw(name,text){let blob=new Blob([text],{type:'application/json'}),url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000)}
function download(name,data){downloadRaw(name,JSON.stringify(data,null,2))}
function currentExport(){download(readerStorage.filename(),state)}
function cardMessage(text){$('saveCardMsg').textContent=text}
function snapshotSummary(v){
 let r=Object.values(v.resources||{}).filter(hasRecord).length;
 return '知恵の種 '+r+'件 ／ 読了 '+(v.read||[]).length+'件 ／ 着想 '+(v.ideas||[]).length+'件 ／ 編集メモ '+Object.keys(v.feedback||{}).length+'件';
}
function refreshAfterReplace(next){
 state=next;persistence=true;$('storeWarning').textContent='';
 layer=0;workspaceMode='';$('workspace').classList.add('hidden');$('storyEnable').checked=false;$('spoilers').checked=false;$('tryAll').checked=false;
 mood=moodData.find(x=>x.id===state.mood)||moodData[6];
 renderPalette();renderRecommendations();updateHeader();
 if(currentView==='notebook')renderNotebook();if(currentView==='settings')renderSettings();
}
function replaceReader(next,reason){
 const committed=reader.replace(next,state,reason);
 // From here the write succeeded; a later display failure is not a failed import.
 try{refreshAfterReplace(committed)}catch(e){state=committed;$('storeWarning').textContent='　記録は保存済みですが、画面を更新できません。ページを再読み込みしてください。';console.error(e)}
}
function renderSaveCards(){
 const box=clear($('saveCards'));
 let cards;
 try{cards=reader.listCards()}catch(e){box.append(el('p','status-warn','セーブカードを取得できません。JSON出力は引き続き利用できます。'));return}
 if(!cards.length){box.append(el('p','quiet','まだセーブカードはありません。今の知恵帳を一枚残してみましょう。'));return}
 for(const c of cards){
  const row=el('article','card'),when=c.created_at?new Date(c.created_at).toLocaleString('ja-JP'):'日時不明';
  row.append(el('h3','',when),el('p','quiet',c.reason));
  if(c.error)row.append(el('p','status-warn','復元保留：'+c.error+'。JSONは持ち出せます。'));
  else row.append(el('p','',snapshotSummary(reader.decode(c.payload))));
  const actions=el('div','action-row');
  actions.append(button('JSON出力',()=>c.raw!==undefined?downloadRaw(readerStorage.filename(c.id),c.raw):download(readerStorage.filename(c.id),c.payload),'small-btn'));
  if(!c.error)actions.append(button('この時点へ戻る',()=>{
   if(!confirm('現在の記録をこのセーブカードの内容に置き換えますか？ 変更がある場合は現在の記録を別のカードに残します。'))return;
   try{replaceReader(c.payload,'復元前の退避');cardMessage('復元しました。現在の記録は置き換え済みです。')}
   catch(e){cardMessage('復元できません：'+e.message+'。現在の記録は変更していません。')}
  },'small-btn'));
  actions.append(button('カードを削除',()=>{
   if(!confirm('このセーブカードだけを削除しますか？ 現在の知恵帳は変更されません。必要なら先にJSONを出力してください。'))return;
   try{reader.removeCard(c.id);renderSaveCards();cardMessage('セーブカードを削除しました。')}catch(e){cardMessage('削除できません：'+e.message)}
  },'small-btn'));
  row.append(actions);box.append(row);
 }
}
for(const a of document.querySelectorAll('[data-view]'))a.addEventListener('click',e=>{e.preventDefault();show(a.dataset.view)});
$('heroSearch').addEventListener('submit',e=>{e.preventDefault();routeCatalog({query:$('heroQuery').value})});
$('refreshRec').onclick=()=>{recOffset+=3;renderRecommendations()};
$('randomBtn').onclick=randomArticle;
$('resetFilters').onclick=()=>routeCatalog();
for(const id of ['query','source','year','theme','seriesFilter','scope','sort','importance','readability','axis','form'])$(id).addEventListener(id==='query'?'input':'change',()=>{page=0;renderResults()});
$('prev').onclick=()=>{page--;renderResults();$('count').scrollIntoView({block:'start'})};$('next').onclick=()=>{page++;renderResults();$('count').scrollIntoView({block:'start'})};
$('early').onclick=()=>routeCatalog({source:'エキサイト',sort:'old'});$('recent').onclick=()=>routeCatalog({sort:'new'});$('shortRoute').onclick=()=>routeCatalog({scope:'short'});
$('storyEnable').onchange=()=>{renderStory();if(!$('storyEnable').checked)$('spoilers').checked=false};
$('spoilers').onchange=()=>{layer=0;renderStory()};$('layerSelect').onchange=()=>{layer=Number($('layerSelect').value);renderLayer()};
$('activeOriginal').onclick=()=>{let box=$('activeLink');if(box.classList.contains('hidden')){box.classList.remove('hidden');box.append(link('原拠点記事を開く ↗',byId.get(story.base_id).url),el('p','quiet','保存稿ではLayer 09の状態です。'))}else{box.classList.add('hidden');clear(box)}};
$('tryAll').onchange=renderUnlocks;$('closeDetail').onclick=()=>{dlg.close();if(currentView==='settings')renderSettings()};
$('exportState').onclick=$('exportAll').onclick=currentExport;
$('saveCard').onclick=()=>{try{reader.makeCard(state);renderSaveCards();cardMessage('新しいセーブカードを残しました。端末外への保管にはJSON出力を使ってください。')}catch(e){cardMessage('セーブカードを保存できません：'+e.message+'。JSONで出力してください。')}};
$('recoverRaw').onclick=()=>{const raw=reader.rawRecovery();if(raw!==null)downloadRaw(readerStorage.filename().replace('ni-ai-reader-','ni-ai-reader-recovery-'),raw)};
$('exportFeedback').onclick=()=>download('ni-ai-editorial-feedback.json',{schema:'ni-ai-editorial-feedback-0.1',items:Object.entries(state.feedback).map(([id,memo])=>({id,memo}))});
$('importState').onchange=async e=>{
 const file=e.target.files[0];if(!file)return;
 try{
  if(file.size>64*1024*1024)throw Error('ファイルが大きすぎます（64 MiBまで）');
  const next=reader.decode(JSON.parse(await file.text()));
  if(confirm('このブラウザの記録を読み込んだ内容で置き換えますか？ 変更がある場合は現在の記録をセーブカードに残します。')){
   replaceReader(next,'JSON読み込み前の退避');$('stateMsg').textContent='読み込みました。';
  }
 }catch(err){$('stateMsg').textContent='読み込みできません：'+err.message+'。現在の記録は変更していません。'}
 finally{e.target.value=''}
};
$('resetState').onclick=()=>{
 if(!confirm('現在の知恵帳を初期化しますか？ 変更がある場合は現在の記録をセーブカードに残します。セーブカードは削除しません。'))return;
 try{replaceReader(initial(),'初期化前の退避');$('stateMsg').textContent='現在の知恵帳を初期化しました。'}
 catch(e){$('stateMsg').textContent='初期化できません：'+e.message+'。現在の記録は変更していません。'}
};
$('soLink').href=learning.so_url;
populateFilters();renderPalette();renderRecommendations();renderThemes();renderExhibits();updateHeader();show('home',{scroll:false});
randomArticle();
})();
