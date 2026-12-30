/* MusicXML, MXL, MIDI 읽기 */
const PARSE=(()=>{
async function unzip(buf){const v=new DataView(buf),u=new Uint8Array(buf);let e=u.length-22;while(e>=0&&v.getUint32(e,true)!=0x06054b50)e--;if(e<0)throw Error('MXL 파일이 손상됐어요');let p=v.getUint32(e+16,true);const F={},n=v.getUint16(e+10,true);
 for(let i=0;i<n;i++){const m=v.getUint16(p+10,true),c=v.getUint32(p+20,true),nl=v.getUint16(p+28,true),x=v.getUint16(p+30,true),k=v.getUint16(p+32,true),o=v.getUint32(p+42,true),nm=new TextDecoder().decode(u.subarray(p+46,p+46+nl)),s=o+30+v.getUint16(o+26,true)+v.getUint16(o+28,true),d=u.subarray(s,s+c);F[nm]=async()=>new TextDecoder().decode(m?await new Response(new Blob([d]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer():d);p+=46+nl+x+k}
 let r=null;if(F['META-INF/container.xml'])r=((await F['META-INF/container.xml']()).match(/full-path="([^"]+)"/)||[])[1];r=r&&F[r]?r:Object.keys(F).find(k=>/\.(musicxml|xml)$/i.test(k)&&!k.startsWith('META'));if(!r)throw Error('MXL 안에 악보가 없어요');return F[r]()}
function xml(t){const D=new DOMParser().parseFromString(t,'text/xml'),root=D.querySelector('score-partwise');if(!root)throw Error('이 MusicXML 형식은 읽을 수 없어요');
 const num=(e,q,d=0)=>{const x=e.querySelector(q);return x?parseFloat(x.textContent):d},notes=[],ms=[];let bpm=0,key=null,base=0;const parts=[...root.querySelectorAll(':scope>part')],total=parts.map(p=>Math.max(1,...[...p.querySelectorAll('staves')].map(e=>+e.textContent||1)));
 // 되돌이표 풀기(첫 파트 기준)
 const M0=[...parts[0].querySelectorAll(':scope>measure')],ord=[];{let st=0,i=0,ps=1,guard=0;const dn=new Set();while(i<M0.length&&guard++<4000){const m=M0[i];if(m.querySelector('repeat[direction="forward"]')&&st!=i){st=i;ps=1}const en=[...m.querySelectorAll('ending')].find(e=>/start/.test(e.getAttribute('type')));if(en){const n=(en.getAttribute('number')||'').split(/[ ,]+/).map(Number);if(!n.includes(ps)){while(i<M0.length&&!M0[i].querySelector('ending[type="stop"],ending[type="discontinue"]'))i++;i++;continue}}ord.push(i);if(m.querySelector('repeat[direction="backward"]')&&!dn.has(i)){dn.add(i);i=st;ps=2;continue}if(dn.has(i)){st=i+1;ps=1}i++}}
 parts.forEach((pt,pi)=>{let div=1,ts=[4,4],tr=0;const Ms=[...pt.querySelectorAll(':scope>measure')],info=Ms.map(m=>{let c=0,mx=0,lt=0;const N=[];for(const e of m.children){const g=e.tagName;if(g=='attributes'){div=num(e,'divisions',div);if(e.querySelector('time beats'))ts=[parseInt(e.querySelector('beats').textContent),num(e,'beat-type',4)];tr=num(e,'transpose>chromatic',tr);const k=e.querySelector('fifths');if(k&&key===null)key=+k.textContent}
   else if(g=='backup')c-=num(e,'duration')/div;else if(g=='forward')c+=num(e,'duration')/div;else if(g=='direction'||g=='sound'){const s=g=='sound'?e:e.querySelector('sound[tempo]'),b=s&&parseFloat(s.getAttribute('tempo'))||(e.querySelector('per-minute')?parseFloat(e.querySelector('per-minute').textContent)*({half:2,quarter:1,eighth:.5}[e.querySelector('beat-unit')?.textContent]||1)*(e.querySelector('beat-unit-dot')?1.5:1):0);if(b&&!bpm)bpm=b}
   else if(g=='note'){if(e.querySelector('grace')||e.querySelector('cue'))continue;const d=num(e,'duration')/div,ch=e.querySelector('chord'),t=ch?lt:c;if(!ch){lt=c;c+=d}mx=Math.max(mx,c);const p=e.querySelector('pitch');if(p)N.push({t,d,p:12*(num(p,'octave')+1)+{C:0,D:2,E:4,F:5,G:7,A:9,B:11}[p.querySelector('step').textContent]+num(p,'alter')+tr,s:base+(num(e,'staff',1)-1),st:!!e.querySelector('tie[type="stop"]'),go:!!e.querySelector('tie[type="start"]')})}mx=Math.max(mx,c)}
   return {N,len:ts[0]*4/ts[1],mx,ts:[...ts],imp:m.getAttribute('implicit')=='yes'}});
  let T=0;const open=new Map();ord.forEach((mi,k)=>{const m=info[mi];if(!m)return;let len=m.len;if(m.mx>0&&m.mx<len-.01&&(k==0||m.imp))len=m.mx;if(!pi)ms.push({t:T,len,ts:m.ts,ok:true});else if(ms[k]){T=ms[k].t;len=ms[k].len}for(const n of m.N){const q=n.s+':'+n.p,o=open.get(q);if(n.st&&o&&Math.abs(o.t+o.d-T-n.t)<.02){o.d+=n.d;if(!n.go)open.delete(q);continue}const x={t:T+n.t,d:n.d,p:n.p,s:n.s,m:k};notes.push(x);if(n.go)open.set(q,x)}T+=len});base+=total[pi]});
 return fin(notes,ms,key||0,bpm)}
function fin(notes,ms,key,bpm){notes.sort((a,b)=>a.t-b.t||a.p-b.p);if(!notes.length)throw Error('음표가 없는 파일이에요');const l=ms[ms.length-1];return {notes,measures:ms,beats:l.t+l.len,ts:ms[0].ts,key,bpm,bad:0}}
function guessKey(notes){const h=Array(12).fill(0);for(const n of notes)h[n.p%12]+=n.d;let b=0,bv=-1;for(let k=-5;k<=6;k++){let s=0;for(const i of [0,2,4,5,7,9,11])s+=h[(((k*7+i)%12)+12)%12];s-=Math.abs(k)*1e-3;if(s>bv+1e-9){bv=s;b=k}}return b}
function midi(buf){const v=new DataView(buf),u=new Uint8Array(buf);if(v.getUint32(0)!=0x4d546864)throw Error('MIDI 파일이 아니에요');const nt=v.getUint16(10),P=v.getUint16(12);if(P&0x8000)throw Error('이 MIDI는 지원하지 않아요');let o=8+v.getUint32(4),bpm=0;const TS=[],tr=[];
 for(let i=0;i<nt&&o<u.length;i++){const e=o+8+v.getUint32(o+4);if(v.getUint32(o)!=0x4d54726b){o=e;i--;continue}o+=8;let t=0,st=0;const N=new Map(),on=new Map();const vl=()=>{let n=0,b;do{b=u[o++];n=n<<7|b&127}while(b&128);return n};
  while(o<e){t+=vl();let b=u[o];if(b&128){o++;if(b<240)st=b}else b=st;if(b==255){const y=u[o++],l=vl();if(y==81&&!bpm)bpm=6e7/(u[o]<<16|u[o+1]<<8|u[o+2]);if(y==88)TS.push([t/P,u[o],2**u[o+1]]);o+=l}else if(b==240||b==247){const l=vl();o+=l}else{const c=b&15,k=b>>4,a=u[o++],w=k==12||k==13?0:u[o++];if(c!=9&&(k==9||k==8)){const q=c*128+a,p=on.get(q);if(p){p.d=t/P-p.t;on.delete(q)}if(k==9&&w){const x={t:t/P,d:.25,p:a};on.set(q,x);(N.get(c)||N.set(c,[]).get(c)).push(x)}}}}
  o=e;for(const x of N.values())tr.push(x)}
 if(!tr.length)throw Error('음표가 없는 MIDI예요');const av=x=>x.reduce((s,n)=>s+n.p,0)/x.length;let notes=[];
 // 가장 높은 트랙을 멜로디로, 트랙이 하나면 가운데 도 근처에서 나누기
 if(tr.length>1){tr.sort((a,b)=>av(b)-av(a));tr.forEach((x,i)=>x.forEach(n=>notes.push({...n,s:i?1:0})))}else for(const n of tr[0])notes.push({...n,s:n.p>=60||av(tr[0])>66?0:1});
 const q=x=>{const a=Math.round(x*4)/4,b=Math.round(x*3)/3;return Math.abs(x-b)<Math.abs(x-a)*.5?b:a};for(const n of notes){const e=q(n.t+n.d);n.t=q(n.t);n.d=Math.max(.25,e-n.t)}
 const t0=Math.floor(Math.min(...notes.map(n=>n.t))/4)*4,end=Math.max(...notes.map(n=>n.t+n.d));if(!TS.length)TS.push([0,4,4]);const ms=[];let t=0;while(t<end-.01&&ms.length<2000){const c=TS.filter(x=>x[0]<=t+.01).pop()||TS[0],L=c[1]*4/c[2];if(!(L>0))break;ms.push({t,len:L,ts:[c[1],c[2]],ok:true});t+=L}
 for(const n of notes)n.m=Math.max(0,ms.findIndex(m=>n.t<m.t+m.len-.01));return fin(notes,ms,guessKey(notes),bpm)}
/* 계이름 텍스트: 마디 번호, RH:/LH:, [구간], (화음), 쉼표, 길이 표시를 읽는다 */
const NOTE={도:0,레:2,미:4,파:5,솔:7,라:9,시:11,do:0,re:2,mi:4,fa:5,sol:7,so:7,la:9,si:11,ti:11,c:0,d:2,e:4,f:5,g:7,a:9,b:11};
function text(src){
 const err=[],secs=[],bars=[];let cur=null,ts=[4,4],bpm=0,hand=null,pend=null;const oc=[4,3],lp=[-1,-1];
 const T=src.normalize('NFC').replace(/[（［]/g,m=>m=='（'?'(':'[').replace(/[）］]/g,m=>m=='）'?')':']').replace(/[：]/g,':').replace(/[｜│]/g,'|').replace(/[♯＃]/g,'#').replace(/♭/g,'b').replace(/[０-９]/g,c=>String.fromCharCode(c.charCodeAt(0)-65248));
 const RX=/^(도|레|미|파|솔|라|시|sol|so|do|re|mi|fa|la|si|ti|[a-g])(##|#|bb|b|샵|플랫)?(-?\d)?(##|#|bb|b|샵|플랫)?/i;
 const one=(w,h)=>{const m=w.match(RX);if(!m||m[0].length!=w.length)return null;const a={'#':1,샵:1,'##':2,b:-1,플랫:-1,bb:-2}[(m[2]||m[4]||'').toLowerCase()]||0,pc=NOTE[m[1].toLowerCase()];let p;if(m[3]!=null)oc[h]=+m[3];else if(lp[h]>=9&&pc<=2)oc[h]++;else if(lp[h]>=0&&lp[h]<=2&&pc>=9)oc[h]--;p=12*(oc[h]+1)+pc+a;if(p<21||p>108)return null;lp[h]=pc;return p};
 // 한 마디 한 손: 칸을 똑같이 나눈다. "라4:2"는 두 칸, "-"는 앞 음 늘이기
 const line=(str,h,ln)=>{const L=str.replace(/([()])/g,' $1 ').replace(/\)\s*:\s*/g,'):').split(/[\s,]+/).filter(Boolean),out=[];let g=null;
  for(let w of L){if(w=='('){g=[];continue}const cl=w.match(/^\)(?::(\d+(?:\.\d+)?))?$/);if(cl){if(g&&g.length)out.push({p:g,n:+(cl[1]||1)});g=null;continue}
   if(/^[-~ー—–_]+$/.test(w)){if(out.length)out[out.length-1].n+=w.length;else out.push({p:[],n:w.length});continue}
   const lm=w.match(/^(.+?):(\d+(?:\.\d+)?)$/);let n=1;if(lm){w=lm[1];n=+lm[2]}let ext=0;while(/[^-~][-~]+$/.test(w)&&!/^-/.test(w)){ext++;w=w.slice(0,-1)}n+=ext;
   if(/^(쉼표?|쉬고|r|rest|x|0|\.|z)$/i.test(w)){if(!g)out.push({p:[],n});continue}
   const ps=w.split(/[+\/]/).map(q=>one(q,h));let P=ps.every(p=>p!=null)?[ps]:null;
   if(!P&&/^(?:(?:도|레|미|파|솔|라|시)(?:#|b)?\d?)+$/.test(w))P=w.match(/(?:도|레|미|파|솔|라|시)(?:#|b)?\d?/g).map(q=>[one(q,h)]); // 붙여 쓴 "도미솔"
   if(!P||P.some(q=>q[0]==null)){err.push(`${ln}번째 줄 "${w}"`);if(!g)out.push({p:[],n});continue}
   if(g)g.push(...P.flat());else P.forEach((q,i)=>out.push({p:q,n:i==P.length-1?n:1}))}
  if(g&&g.length)out.push({p:g,n:1});return out};
 const bar=()=>{cur={h:[[],[]]};bars.push(cur);if(pend!=null){secs.push({m:bars.length-1,name:pend});pend=null}return cur};
 let k=[0,0],st=0; // 손마다 채운 마디 위치
 const feed=(h,str,ln)=>{const parts=str.split('|').map(x=>x.trim());while(parts.length&&!parts[0])parts.shift();while(parts.length&&!parts[parts.length-1])parts.pop();for(const p of parts){const v=line(p,h,ln);if(!v.length)continue;let i=Math.max(st,k[h]);while(bars.length<=i)bar();bars[i].h[h].push(...v);bars[i].l=1;k[h]=i+1}};
 const free=[];T.split(/\r?\n/).forEach((raw,i)=>{let s=raw.replace(/\t/g,' ').trim(),ln=i+1;if(!s)return;let m;
  if(m=s.match(/^[\[【<](.+?)[\]】>]$/)){pend=m[1].trim();st=Math.max(k[0],k[1],st);return}
  if(m=s.match(/(?:bpm|빠르기|템포|tempo)\s*[:=]?\s*(\d{2,3})/i)||s.match(/^[♩]\s*=\s*(\d{2,3})/)){bpm=+m[1];return}
  if(m=s.match(/^(?:박자|time)?\s*[:=]?\s*(\d{1,2})\s*\/\s*(2|4|8)(?:\s*박자?)?$/i)){if(+m[1]>0&&+m[1]<=15)ts=[+m[1],+m[2]];return}
  if(/^(?:제?\s*)?(?:마디\s*|m\.?\s*|bar\s*)?#?\d{1,3}\s*(?:마디)?\s*[.:)]?$/i.test(s)){st=Math.max(k[0],k[1],st);return}
  if(m=s.match(/^(?:\d{1,3}\s*[.:)]?\s+)?(rh|lh|r|l|오른손|왼손|멜로디|반주|베이스|melody|bass|right|left)\s*[:=]\s*(.*)$/i)){const h=/^(l|lh|왼|반주|베이스|bass|left)/i.test(m[1])?1:0;if(/^\d/.test(s)&&k[h]>st)st=k[h];feed(h,m[2],ln);return}
  // 손 표시가 없는 줄: 음이 대부분이면 멜로디로
  const w=s.replace(/^\d{1,3}\s*[.:)]\s*/,'').replace(/[()|,]/g,' ').split(/\s+/).filter(Boolean),ok=w.filter(q=>/^[-~.]+$/.test(q)||/^(쉼표?|r|x)$/i.test(q)||one(q.replace(/:\d.*$|[-~]+$/,''),0)!=null||/^(?:(?:도|레|미|파|솔|라|시)(?:#|b)?\d?)+[-~]*$/.test(q)).length;
  if(ok&&ok>=w.length*.6)free.push([s.replace(/^\d{1,3}\s*[.:)]\s*/,''),ln])});
 const L=ts[0]*4/ts[1];
 if(!bars.length&&free.length){const Z=()=>{err.length=0;oc[0]=4;lp[0]=-1};Z();if(free.some(f=>f[0].includes('|'))||free.length>1&&free.every(f=>line(f[0],0,f[1]).length<=16)){Z();for(const [s,ln] of free){st=k[0];feed(0,s,ln)}}else{Z();const v=free.flatMap(([s,ln])=>line(s,0,ln)),u=v.length>16?.5:1;let c=null,t=0;for(const e of v){if(!c||t>=L/u-.01){c=bar();t=0;c.u=u}c.h[0].push(e);t+=e.n}}}
 const notes=[],ms=[];let t=0;bars.forEach((b,i)=>{b.h.forEach((v,h)=>{const n=v.reduce((a,e)=>a+e.n,0);if(!n)return;const u=b.u||L/n;let c=0;for(const e of v){for(const p of new Set(e.p))notes.push({t:t+c,d:e.n*u,p,s:h,m:i});c+=e.n*u}});ms.push({t,len:L,ts,ok:true});t+=L});
 if(!notes.length)throw Error(err.length?`읽지 못한 글자가 있어요: ${err.slice(0,3).join(', ')}`:'계이름을 찾지 못했어요. "RH: 라4 도5 미5" 처럼 적어 주세요');
 if(!notes.some(n=>n.s==0))for(const n of notes)n.s=0;
 const S=fin(notes,ms,guessKey(notes),bpm);S.sections=secs;S.warn=err;return S}
return {async file(f){const b=await f.arrayBuffer(),n=f.name.toLowerCase(),h=new Uint8Array(b,0,4);if(h[0]==0x4d&&h[1]==0x54)return midi(b);if(h[0]==0x50&&h[1]==0x4b)return xml(await unzip(b));let t=new TextDecoder(h[0]==0xff||h[0]==0xfe?'utf-16':'utf-8').decode(b);return xml(t)},xml,midi,text};
})();
