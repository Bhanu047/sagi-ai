'use strict';
// Reads files on this PC. Nothing is uploaded anywhere.
const Files=(()=>{
 const TXT=/\.(txt|md|csv|tsv|json|log|xml|html?|py|sql|js|ts|java|c|cpp|cs|css|ya?ml|ini|srt|rtf)$/i,IMG=/\.(png|jpe?g|webp|gif|bmp)$/i;
 // ---- storage for file contents
 let dbp;const db=()=>dbp||=new Promise((ok,no)=>{const r=indexedDB.open('sagi',1);r.onupgradeneeded=()=>r.result.createObjectStore('files');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
 const tx=async(mode,fn)=>{const d=await db();return new Promise((ok,no)=>{const t=d.transaction('files',mode),r=fn(t.objectStore('files'));t.oncomplete=()=>ok(r.result);t.onerror=t.onabort=()=>no(t.error||Error('Storage is full'))})};
 const put=(id,v)=>tx('readwrite',s=>s.put(v,id)),get=id=>tx('readonly',s=>s.get(id)),del=id=>tx('readwrite',s=>s.delete(id)),keys=()=>tx('readonly',s=>s.getAllKeys());

 // ---- zip files (docx, xlsx, pptx)
 async function unzip(buf){const d=new DataView(buf),u=new Uint8Array(buf),dec=new TextDecoder();let e=u.length-22;while(e>=0&&d.getUint32(e,true)!==0x06054b50)e--;if(e<0)throw Error('This file is damaged or locked with a password.');
  const map=new Map();let p=d.getUint32(e+16,true);for(let n=d.getUint16(e+10,true);n--;){const nl=d.getUint16(p+28,true);map.set(dec.decode(u.subarray(p+46,p+46+nl)),{m:d.getUint16(p+10,true),c:d.getUint32(p+20,true),o:d.getUint32(p+42,true)});p+=46+nl+d.getUint16(p+30,true)+d.getUint16(p+32,true)}
  return{names:[...map.keys()],async xml(n){const f=map.get(n);if(!f)return null;const s=f.o+30+d.getUint16(f.o+26,true)+d.getUint16(f.o+28,true),raw=u.subarray(s,s+f.c);
   const t=f.m===0?dec.decode(raw):await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();return new DOMParser().parseFromString(t,'application/xml')}}}
 const all=(n,t)=>[...n.getElementsByTagNameNS('*',t)],num=s=>+(s.match(/(\d+)\.xml$/)||[0,0])[1];
 const para=p=>{let s='';const go=n=>{for(const c of n.childNodes){const k=c.localName;if(k==='t')s+=c.textContent;else if(k==='tab')s+='\t';else if(k==='br'||k==='cr')s+='\n';else if(k!=='pPr'&&k!=='rPr'&&k!=='del'&&k!=='Fallback')go(c)}};go(p);return s};
 async function docx(b){const z=await unzip(b),x=await z.xml('word/document.xml');if(!x)throw Error('I could not open this Word file.');
  const out=[],walk=n=>{for(const c of n.children){if(c.localName==='p')out.push(para(c));else if(c.localName==='tbl')for(const r of all(c,'tr'))out.push([...r.children].filter(k=>k.localName==='tc').map(k=>all(k,'p').map(para).join(' ')).join(' | '));else if(c.localName!=='sectPr')walk(c)}};
  for(const n of z.names.filter(n=>/^word\/header\d+\.xml$/.test(n)))out.push(all(await z.xml(n),'p').map(para).join('\n'));
  walk(x.documentElement);return out.join('\n')}
 async function pptx(b){const z=await unzip(b),out=[];for(const n of z.names.filter(n=>/^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a,b)=>num(a)-num(b)))out.push('[Slide '+num(n)+']\n'+all(await z.xml(n),'p').map(para).filter(Boolean).join('\n'));return out.join('\n\n')}
 async function xlsx(b){const z=await unzip(b),ss=await z.xml('xl/sharedStrings.xml'),S=ss?all(ss,'si').map(si=>all(si,'t').map(t=>t.textContent).join('')):[];
  const wb=await z.xml('xl/workbook.xml'),rel=await z.xml('xl/_rels/workbook.xml.rels'),st=await z.xml('xl/styles.xml'),R={};if(rel)for(const r of all(rel,'Relationship'))R[r.getAttribute('Id')]=r.getAttribute('Target').replace(/^\/?(xl\/)?/,'xl/');
  const custom={};if(st)for(const f of all(st,'numFmt'))custom[f.getAttribute('numFmtId')]=f.getAttribute('formatCode')||'';
  const xf=st&&all(st,'cellXfs')[0],isDate=xf?[...xf.children].map(x=>{const i=+x.getAttribute('numFmtId');return(i>=14&&i<=17)||i===22||/[dy]/i.test((custom[i]||'').replace(/"[^"]*"|\[[^\]]*\]|\\./g,''))}):[];
  const out=[];for(const s of all(wb,'sheet')){const x=await z.xml(R[s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id')]);if(!x)continue;out.push('[Sheet: '+s.getAttribute('name')+']');
   for(const r of all(x,'row')){const row=[];for(const c of all(r,'c')){const L=(c.getAttribute('r')||'').replace(/\d/g,'');let i=0;for(const h of L)i=i*26+h.charCodeAt(0)-64;const t=c.getAttribute('t'),v=all(c,'v')[0]?.textContent??'';
     let o=t==='s'?S[+v]??'':t==='inlineStr'?all(c,'t').map(k=>k.textContent).join(''):t==='b'?(v==='1'?'TRUE':'FALSE'):v;if((!t||t==='n')&&v&&isDate[+c.getAttribute('s')])o=new Date(Math.round((+v-25569)*864e5)).toISOString().slice(0,+v%1?16:10).replace('T',' ');row[(i||row.length+1)-1]=o}
    if(row.some(Boolean))out.push(Array.from(row,k=>k??'').join(' | '))}}
  return out.join('\n')}

 // ---- pictures and PDFs
 function shrink(src,w,h,max=1280){const k=Math.min(1,max/Math.max(w,h)),c=document.createElement('canvas');c.width=Math.max(1,Math.round(w*k));c.height=Math.max(1,Math.round(h*k));const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(src,0,0,c.width,c.height);return c.toDataURL('image/jpeg',.88).split(',')[1]}
 async function image(f,max){let b;try{b=await createImageBitmap(f)}catch{throw Error('I could not open this picture.')}return{images:[shrink(b,b.width,b.height,max)]}}
 let lib;async function pdf(buf,step){lib||=await import('/pdf.mjs');lib.GlobalWorkerOptions.workerSrc='/pdfworker.mjs';let d;const task=lib.getDocument({data:buf,wasmUrl:'/',isEvalSupported:false,verbosity:0});
  try{d=await task.promise}catch(e){throw Error(e.name==='PasswordException'?'This PDF is locked with a password. Save a copy without the password and try again.':'I could not open this PDF.')}
  const out=[];let n=0;for(let i=1;i<=d.numPages;i++){step?.('Reading page '+i+' of '+d.numPages);const pg=await d.getPage(i),t=(await pg.getTextContent()).items.map(x=>(x.str??'')+(x.hasEOL?'\n':'')).join('');n+=t.replace(/\s/g,'').length;out.push('[Page '+i+']\n'+t.trim());pg.cleanup()}
  let r={text:out.join('\n\n'),pages:d.numPages};
  if(n<d.numPages*20){const images=[];for(let i=1;i<=Math.min(4,d.numPages);i++){step?.('Looking at page '+i);const pg=await d.getPage(i),v0=pg.getViewport({scale:1}),v=pg.getViewport({scale:1280/Math.max(v0.width,v0.height)}),c=document.createElement('canvas');c.width=v.width;c.height=v.height;await pg.render({canvas:c,canvasContext:c.getContext('2d'),viewport:v}).promise;images.push(shrink(c,c.width,c.height))}r={images,pages:d.numPages,scan:true}}
  await task.destroy();return r}
 function plainText(buf){const u=new Uint8Array(buf);if(u[0]===255&&u[1]===254)return new TextDecoder('utf-16le').decode(buf);const t=new TextDecoder().decode(buf);return t.includes('\uFFFD')?new TextDecoder('windows-1252').decode(buf):t}
 async function read(f,step,max){
  if(f.size>60e6)throw Error('This file is too big. The limit is 60 MB.');
  if(IMG.test(f.name)||/^image\/(png|jpeg|webp|gif|bmp)$/.test(f.type))return image(f,max);
  const x=(f.name.match(/\.(\w+)$/)||[])[1]?.toLowerCase();
  if(!['pdf','docx','xlsx','pptx'].includes(x)&&!TXT.test(f.name)&&!f.type.startsWith('text/'))throw Error(/^(doc|xls|ppt)$/.test(x||'')?'This is an old Office file. Open it, choose Save As, and pick .'+x+'x.':'Sagi cannot read this type of file yet.');
  const buf=await f.arrayBuffer();let r;
  if(x==='pdf')r=await pdf(buf,step);else r={text:x==='docx'?await docx(buf):x==='xlsx'?await xlsx(buf):x==='pptx'?await pptx(buf):plainText(buf)};
  if(r.text!=null){r.text=r.text.replace(/\u0000/g,'').replace(/[ \t]+\n/g,'\n').replace(/\n{3,}/g,'\n\n').trim();if(!r.text)throw Error('I found no words in this file.')}
  return r}

 // ---- choosing what fits in Sagi's attention
 const cost=s=>{let n=0;for(let i=0;i<s.length;i++)n+=s.charCodeAt(i)<128?.3:1;return n};
 const words=s=>s.toLowerCase().match(/[\p{L}\p{M}\p{N}]{2,}/gu)||[],STOP=new Set('the and for are was what which who how why when where does did can you your this that with from file document about tell give show please is it in on of to me my an be do or as at by'.split(' '));
 const stem=w=>w.length>4?w.replace(/(ing|ed|es|s)$/,''):w;
 function split(t){const out=[];let c='';for(const l of t.split('\n'))for(const p of l.match(/[\s\S]{1,1200}/g)||['']){if(c.length+p.length>1200){out.push(c);c=''}c+=p+'\n'}if(c.trim())out.push(c);return out}
 // docs: [{name,text}] -> text for the model. Whole files when they fit, otherwise the parts that match the question.
 function fit(docs,question,budget=8000){if(!docs.length)return{text:'',cut:false};
  const total=docs.reduce((n,d)=>n+cost(d.text),0);if(total<=budget)return{cut:false,text:docs.map(d=>'=== File: '+d.name+' ===\n'+d.text).join('\n\n')};
  const parts=docs.flatMap((d,k)=>split(d.text).map((t,i)=>({k,i,t,w:words(t).map(stem),c:cost(t)}))),q=[...new Set(words(question).filter(w=>!STOP.has(w)).map(stem))],df={};
  for(const w of q)df[w]=parts.filter(p=>p.w.includes(w)).length;const avg=parts.reduce((n,p)=>n+p.w.length,0)/parts.length||1;
  for(const p of parts){p.s=0;for(const w of q){const f=p.w.filter(x=>x===w).length;if(f)p.s+=Math.log(1+(parts.length-df[w]+.5)/(df[w]+.5))*f*2.2/(f+1.2*(.25+.75*p.w.length/avg))}}
  const pick=new Set;let left=budget;const take=p=>{if(p&&!pick.has(p)&&p.c<=left){pick.add(p);left-=p.c}};
  docs.forEach((_,k)=>take(parts.find(p=>p.k===k&&p.i===0)));
  for(const p of parts.filter(p=>p.s>0).sort((a,b)=>b.s-a.s)){if(left<budget*.25)break;take(p)}
  const rest=parts.filter(p=>!pick.has(p)),need=Math.max(1,Math.floor(left/(rest.reduce((n,p)=>n+p.c,0)/rest.length||1)));for(let i=0;i<need;i++)take(rest[Math.floor((i+.5)*rest.length/need)]);
  return{cut:true,text:docs.map((d,k)=>{const mine=parts.filter(p=>p.k===k&&pick.has(p));let last=-1,s='=== File: '+d.name+' (long file, only some parts are shown) ===\n';for(const p of mine){if(p.i!==last+1)s+='[...]\n';s+=p.t;last=p.i}return s}).join('\n\n')}}
 return{read,put,get,del,keys,fit}
})();
