/* 음표를 장르별로 편곡하기. score {notes:[{t,d,p,s,ns}], measures:[{t,len,ts}], beats, key} */
const ARR=(()=>{
const mod=(a,b)=>((a%b)+b)%b,E=1e-3;
function rng(s){return()=>{s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
/* ---------- 분석 ---------- */
function melody(S){
 const by=new Map();for(const n of S.notes)if(n.s==0){const k=Math.round(n.t*48);const o=by.get(k);if(!o||n.p>o.p)by.set(k,n)}
 const L=[...by.values()].sort((a,b)=>a.t-b.t),out=[];
 for(const n of L){const l=out[out.length-1];if(l&&l.t+l.d>n.t+E&&n.p<l.p-3&&l.t+l.d-n.t>=n.d-E)continue;if(l&&l.t+l.d>n.t)l.d=n.t-l.t;out.push({t:n.t,d:n.d,p:n.p})}
 return out.filter(n=>n.d>.05);
}
function tonic(S){
 const MA=[6.35,2.23,3.48,2.33,4.38,4.09,2.52,5.19,2.39,3.66,2.29,2.88],MI=[6.33,2.68,3.52,5.38,2.6,3.53,2.54,4.75,3.98,2.69,3.34,3.17],h=Array(12).fill(0);
 for(const n of S.notes)h[n.p%12]+=Math.min(n.d,2);const ma=mod(S.key*7,12),mi=mod(ma+9,12),c=(P,r)=>{let s=0;for(let i=0;i<12;i++)s+=P[i]*h[(i+r)%12];return s};
 const last=S.notes.length?S.notes.reduce((a,b)=>b.t>a.t+E||Math.abs(b.t-a.t)<E&&b.p<a.p?b:a).p%12:0;
 const minor=c(MI,mi)*(last==mi?1.08:1)>c(MA,ma)*(last==ma?1.08:1);return {r:minor?mi:ma,minor,ma};
}
const Q={maj:[0,4,7],min:[0,3,7],7:[0,4,7,10],maj7:[0,4,7,11],m7:[0,3,7,10],dim:[0,3,6],m7b5:[0,3,6,10],sus4:[0,5,7]};
function chords(S,K){
 const seg=[];for(const m of S.measures){const L=m.len,six=m.ts[1]==8&&m.ts[0]%3==0,u=six?(L>3.1?L/Math.round(L/3):L):L>=3.9?L/2:L;for(let t=0;t<L-E;t+=u)seg.push({t:m.t+t,len:Math.min(u,L-t)})}
 const solo=!S.notes.some(n=>n.s>0),dia=new Set([0,2,4,5,7,9,11].map(i=>(i+K.ma)%12));
 const cand=[];for(let r=0;r<12;r++)for(const q in Q)cand.push({r,q,set:new Set(Q[q].map(i=>(i+r)%12))});
 const pri=c=>{let p=0;for(const x of c.set)if(!dia.has(x))p-=K.minor&&x==mod(K.r+11,12)&&c.r==mod(K.r+7,12)?.05:.22;const d=mod(c.r-K.ma,12);p+={0:.12,5:.1,7:.1,9:.1,2:.05,4:.02}[d]||0;p-={7:.05,maj7:.08,m7:.06,dim:.16,m7b5:.18,sus4:.2}[c.q]||0;return p*(solo?1.6:1)};
 const P=cand.map(pri);let prev=null;const back=[];
 for(const s of seg){const w=Array(12).fill(0);let tot=0,low=null;for(const n of S.notes){if(n.t>s.t+s.len-E||n.t+n.d<s.t+E)continue;const o=Math.min(n.t+n.d,s.t+s.len)-Math.max(n.t,s.t);const v=o*(n.t<s.t+.05?1.4:1)*(n.s>0?1.2:1)+.05;w[n.p%12]+=v;tot+=v;if(!solo&&n.t<s.t+s.len*.5&&(!low||n.p<low.p))low=n}
  const e=cand.map((c,i)=>{if(!tot)return P[i];let a=0;for(let k=0;k<12;k++)if(c.set.has(k))a+=w[k];else a-=w[k]*.55;let r=w[c.r]>0?.12:-.1;return a/tot+r+(low&&low.p%12==c.r?.28:0)+P[i]});
  if(!prev){prev=e;back.push(null);continue}let bi=0;for(let i=1;i<prev.length;i++)if(prev[i]>prev[bi])bi=i;const b=[];const nx=e.map((v,i)=>{const stay=prev[i]+.12,mv=prev[bi];b.push(stay>=mv?i:bi);return v+Math.max(stay,mv)});back.push(b);prev=nx}
 let i=prev?prev.indexOf(Math.max(...prev)):0;const out=[];for(let k=seg.length-1;k>=0;k--){out[k]={...seg[k],r:cand[i].r,q:cand[i].q};if(back[k])i=back[k][i]}
 return out;
}
function analyze(S){const K=tonic(S),mel=melody(S);return {K,mel,ch:chords(S,K)}}
/* ---------- 편곡 도구 ---------- */
function rich(c,K,lv){ // 화음에 7음, 9음 얹기
 const third=Q[c.q].includes(3)?3:Q[c.q].includes(5)?5:4,five=Q[c.q].includes(6)?6:7;let sev=c.q=='maj7'?11:['7','m7','m7b5'].includes(c.q)?10:third==3?(five==6?10:10):c.r==mod(K.ma+7,12)||c.r==K.r&&lv=='funk'?10:11;
 if(third==5)sev=10;const nine=third==3&&(five==6||c.r==mod(K.ma+4,12))?null:14;return {third,five,sev,nine,root:c.r};
}
function near(pcs,lo,hi,prev){ // 가장 가까운 자리로 화음 배치
 const c=prev&&prev.length?prev.reduce((a,b)=>a+b,0)/prev.length:(lo+hi)/2;const o=[];pcs.forEach(pc=>{let b=null;for(let p=lo;p<=hi;p++)if(p%12==mod(pc,12)&&!o.includes(p)&&(b===null||Math.abs(p-c)<Math.abs(b-c)))b=p;if(b!==null)o.push(b)});return o.sort((a,b)=>a-b);
}
const put=(pc,lo)=>lo+mod(pc-lo,12);
function fit(mel,lo,hi){if(!mel.length)return 0;const s=mel.map(n=>n.p).sort((a,b)=>a-b),m=s[s.length>>1];let b=0,bv=1e9;for(let o=-36;o<=36;o+=12){let v=Math.abs(m+o-(lo+hi)/2)*.15;for(const p of s)v+=(Math.max(0,lo-p-o)+Math.max(0,p+o-hi))*8/s.length;v+=Math.abs(o)*.02;if(v<bv){bv=v;b=o}}return b}
const clamp=(p,lo,hi)=>{while(p<lo)p+=12;while(p>hi)p-=12;return p};
function phrase(mel){return mel.map((n,i)=>{const a=mel[i-1],b=mel[i+1];let v=.72+Math.min(.12,(n.p-66)*.008);if(n.t%1<E)v+=.05;if(!a||n.t-a.t-a.d>.4)v+=.04;if(b&&b.p<n.p&&a&&a.p<n.p)v+=.05;return {...n,v}})}
const STY={
 jazz:{name:'재즈',bpm:b=>b,swing:.64,rev:.16},funk:{name:'펑크 (Funk)',bpm:b=>Math.max(92,Math.min(116,b)),swing:.5,rev:.08},punk:{name:'펑크 록 (Punk)',bpm:b=>Math.max(150,Math.min(190,b*1.3)),swing:.5,rev:.08},
 piano:{name:'피아노',bpm:b=>b,swing:.5,rev:.2},orch:{name:'오케스트라',bpm:b=>b*.95,swing:.5,rev:.34},bossa:{name:'보사노바',bpm:b=>Math.max(100,Math.min(150,b)),swing:.5,rev:.16},
 lofi:{name:'로파이',bpm:b=>Math.max(66,Math.min(86,b*.8)),swing:.57,rev:.14},chip:{name:'8비트',bpm:b=>Math.max(110,b*1.1),swing:.5,rev:0},box:{name:'오르골',bpm:b=>b*.85,swing:.5,rev:.3},raw:{name:'원본',bpm:b=>b,swing:.5,rev:.14}};
/* ---------- 장르 ---------- */
function make(S,A,style,opt={}){
 const R=rng(opt.seed||7),T={},drums=[],tr=(i,g=1,pan=0,rev=1)=>T[i+pan]||(T[i+pan]={key:i+pan,inst:i,gain:g,pan,rev,role:/bass|^tri$/.test(i)?'베이스':i=='timpani'?'리듬':'반주',notes:[]});
 const add=(k,t,d,p,v)=>{if(d>0&&p>10)k.notes.push({t:Math.max(0,t),d,p,v:Math.max(.08,Math.min(1,v))})},dr=(k,t,v)=>drums.push({k,t,v});
 const {K,ch}=A,mel=phrase(A.mel),end=S.beats,ms=S.measures,nb=ms.length;
 const chAt=t=>{let l=0,h=ch.length-1;while(l<h){const m=l+h+1>>1;if(ch[m].t<=t+E)l=m;else h=m-1}return ch[l]};
 const SL=nb<=13?4:8,US=(S.sections||[]).map(x=>x.m).filter((m,i,a)=>m<nb&&(!i||m>a[i-1])),named=US.length>1;if(named)US[0]=0;const secs=named?US.length:Math.max(1,Math.round(nb/SL)),ST=named?US:Array.from({length:secs},(_,i)=>i*SL),sec=i=>{let k=0;while(k<ST.length-1&&ST[k+1]<=i)k++;return k},isS=i=>named?ST.includes(i):i%SL==0,isE=i=>i==nb-1||isS(i+1),secAt=t=>{let i=0;while(i<nb-1&&ms[i+1].t<=t+E)i++;return sec(i)};
 const kind=m=>m.ts[1]==8&&m.ts[0]%3==0?6:Math.abs(m.len-3)<E?3:4; // 6: 3박 묶음 8분
 const each=f=>ms.forEach((m,i)=>f(m,i,kind(m),isE(i)));
 const last=ch[ch.length-1],fr=last?rich(last,K,style):null;
 const steps=(m,pat,f)=>{const n=Math.round(m.len*4);for(let i=0;i<n;i++){const v=pat[i%pat.length];if(v)f(m.t+i/4,v,i)}};
 const segs=f=>ch.forEach((c,i)=>f(c,rich(c,K,style),ch[i+1],i));
 const lead=(inst,g,lo,hi,sel=()=>true,o={})=>{const k=tr(inst,g,o.pan||0,o.rev??1);k.role='멜로디';const sh=(o.sh??fit(mel,lo,hi))+(o.oct||0)*12;for(const n of mel)if(sel(n))add(k,n.t+(n.dt||0),(n.d-(n.dt||0))*(o.leg||.95),clamp(n.p+sh,lo,hi),n.v*(o.v||1));return k};
 const under=(n,c)=>{const pcs=[c.root,c.root+c.third,c.root+c.five].map(x=>mod(x,12));for(let p=n.p-3;p>n.p-10;p--)if(pcs.includes(mod(p,12)))return p;return n.p-12};
 let pv=null;
 if(style=='raw'){const k=tr('acoustic_grand_piano',1),l=tr('acoustic_grand_piano',1,.01);k.role='오른손';l.role='왼손';for(const n of S.notes)add(n.s==0?k:l,n.t,n.d,n.p,n.s==0?.72:.58)}

 if(style=='jazz'){
  mel.forEach((n,i)=>{const a=mel[i-1];if(n.d>=1&&Math.abs(n.t%1)<E&&n.t>1&&R()<.38&&(!a||a.d>=1&&a.t+a.d>n.t-.6)){n.dt=-.5;if(a&&a.t+a.d>n.t-.5)a.d=n.t-.5-a.t}});
  const two=secs>1;lead('tenor_sax',.95,46,79,n=>!two||secAt(n.t)%2==0);if(two)lead('trumpet',.72,54,86,n=>secAt(n.t)%2==1);
  if(secs>2)lead('vibraphone',.3,58,90,n=>secAt(n.t)==secs-1,{pan:.3});
  const b=tr('acoustic_bass',1.15,0,.3);let cur=36;
  each((m,mi,k)=>{const beats=k==6?m.len/1.5:Math.round(m.len),u=m.len/beats;for(let i=0;i<beats;i++){const t=m.t+i*u,c=chAt(t),q=rich(c,K,style),nx=chAt(Math.min(end-.01,t+u)),change=nx.t>t+E&&nx!==c;let p;
    if(Math.abs(t-c.t)<E)p=near([c.r],28,48,[cur])[0];else if(change){const g=near([nx.r],28,48,[cur])[0];p=g+(R()<.5?1:-1)}else p=near([[q.third,q.five,q.five,q.sev][R()*4|0]+c.r],28,50,[cur+(R()<.5?4:-3)])[0];
    if(p==cur&&!(Math.abs(t-c.t)<E))p+=p<40?12:-12;cur=p;add(b,t,u*.92,p,.8+R()*.1);if(R()<.1)add(b,t+u*.5,u*.3,p,.45)}});
  const pn=tr('acoustic_grand_piano',.85,-.25),PT=[[0,1.5],[.5,2],[1.5],[0,2.5],[1,2.5],[.5,1.5,3]];
  each((m,mi,k)=>{const P=PT[R()*PT.length|0];for(const h of P){if(h>=m.len-.1)continue;const t=m.t+h,c=chAt(Math.min(end-.01,t+(h%1?.5:0))),q=rich(c,K,style),pc=[q.third,q.sev,q.nine??0,q.five].map(x=>x+c.r);pv=near(pc,53,72,pv);const d=R()<.55?.35:.9;pv.forEach(p=>add(pn,t,d,p,.5+R()*.12))}});
  each((m,mi,k,f)=>{const n=k==6?m.len/1.5:Math.round(m.len),u=m.len/n;if(isS(mi))dr('crash',m.t,.35);for(let i=0;i<n;i++){const t=m.t+i*u;dr('ride',t,i%2?.62:.5);if(k==3?i==1:i%2)dr('ride',t+u/2,.36),dr('foot',t,.5);dr('kick',t,i?.13:.24);if(R()<.22)dr('brush',t+u/2,.3)}if(f){dr('snare',m.t+m.len-1,.35);dr('snare',m.t+m.len-.5,.5);dr('tom',m.t+m.len-.75,.4)}else if(R()<.3)dr('rim',m.t+m.len-u,.35)});
 }
 if(style=='funk'){
  lead('alto_sax',.95,52,84,n=>secAt(n.t)%2==0||secs<2,{leg:.8});if(secs>1){lead('brass_section',.8,50,82,n=>secAt(n.t)%2==1,{leg:.75});lead('tenor_sax',.4,46,76,n=>secAt(n.t)%2==1,{leg:.75,pan:.2})}
  const b=tr('slap_bass_1',1.2,0,.2),cl=tr('clavinet',.55,-.4),g=tr('electric_guitar_muted',.75,.45),br=tr('brass_section',.5,.15);
  const BP={4:[[1,0,0,.4,0,0,2,0,0,0,1,0,.5,0,2,0],[1,0,.4,0,0,0,2,0,1,0,0,.6,0,3,0,2],[1,0,0,2,0,0,1,0,0,.5,3,0,0,0,4,4]],3:[[1,0,0,.4,0,0,2,0,3,0,1,0]],6:[[1,0,0,.4,2,0,1,0,.5,0,3,0]]};
  each((m,mi,k,f)=>{const P=BP[k][(mi%4==3?2:mi%2)%BP[k].length];steps(m,P,(t,v,i)=>{const c=chAt(t),q=rich(c,K,style),r=put(c.r,28);add(b,t,v<1?.12:v==1?.34:.22,v==2?r+12:v==3?r+10:v==4?r+q.five:r,v<1?.35:v==2?.95:.88)});
   const CP=k==4?[0,0,1,0,1,0,0,1,0,1,1,0,1,0,0,.6]:[0,0,1,0,1,0,1,0,0,1,1,0];steps(m,CP,(t,v)=>{const c=chAt(t),q=rich(c,K,style);pv=near([q.third,q.sev,q.nine??q.five].map(x=>x+c.r),55,73,pv);pv.forEach(p=>add(cl,t,.16,p,.6*v))});
   for(let i=0;i<m.len*4;i++){const c=chAt(m.t+i/4);add(g,m.t+i/4,.1,put(c.r+(i%4==2?7:0),52),i%4==2?.75:.38+R()*.12)}
   if(mi%2==1){const at=k==4?[2.5,3.25]:[2,2.5];for(const h of at){if(h>=m.len)continue;const c=chAt(m.t+h),q=rich(c,K,style);near([0,q.third,q.five,q.sev].map(x=>x+c.r),58,77).forEach(p=>add(br,m.t+h,.2,p,.7))}}
   const D=k==4?[[1,0,0,.6,0,0,0,.7,0,0,1,0,0,.5,0,0],[0,0,0,0,1,0,0,.25,0,.25,0,0,1,0,0,.3]]:k==3?[[1,0,0,.6,0,0,.8,0,0,0,.6,0],[0,0,0,0,1,0,0,.25,1,0,0,.3]]:[[1,0,0,0,.6,0,0,0,.6,0,.7,0],[0,0,0,0,0,0,1,0,0,.3,0,0]];
   steps(m,D[0],(t,v)=>dr('kick',t,v*.95));if(!(f&&k==4))steps(m,D[1],(t,v)=>dr('snare',t,v*.85));else{steps({...m,len:3},D[1],(t,v)=>dr('snare',t,v*.85));[3,3.25,3.5,3.75].forEach((h,i)=>dr(i%2?'tom':'snare',m.t+h,.6+i*.1))}
   for(let i=0;i<m.len*4;i++)dr(i%16==14||k!=4&&i%12==10?'open':'hat',m.t+i/4,i%4==0?.55:i%2==0?.45:.25);if(isS(mi))dr('crash',m.t,.6)});
 }
 if(style=='punk'){
  const sh=fit(mel,57,81);lead('distortion_guitar',.95,55,84,()=>true,{sh,leg:1});lead('distortion_guitar',.3,43,72,n=>secAt(n.t)%2==1,{sh:sh-12,pan:.01,leg:1});
  const L=tr('distortion_guitar',.5,-.8),Rg=tr('distortion_guitar',.5,.8),b=tr('electric_bass_pick',1.15,0,.2);
  each((m,mi,k,f)=>{for(let i=0;i<m.len*2;i++){const t=m.t+i/2,c=chAt(t),r=put(c.r,40),stop=isE(mi)&&t>m.t+m.len-1;const five=rich(c,K,style).five;if(!stop){for(const [x,o] of [[L,.006],[Rg,.014]])for(const p of [r,r+five,r+12])add(x,t+o,i%2?.36:.46,p,i%2?.55:.7);add(b,t,.44,put(c.r,28),i%2?.7:.85)}else if(t<m.t+m.len-.9)for(const x of [L,Rg])for(const p of [r,r+five,r+12])add(x,t,.9,p,.75)}
   const n=m.len*2;for(let i=0;i<n;i++){const t=m.t+i/2;if(f&&i>=n-2){dr('snare',t,.8);dr('snare',t+.25,.85);dr('tom',t+.25,.7);continue}
     if(k==6){if(i%6==0||i%6==5)dr('kick',t,.95);if(i%6==3)dr('snare',t,.95)}else{if(i%2==0)dr('kick',t,.95);else dr('snare',t,.9);if(i%8==5&&mi%2)dr('kick',t+.25,.7)}
     dr(sec(mi)%2?'crash':'open',t,sec(mi)%2?(i%2?0:.32):i%2?.22:.38)}if(mi%4==0)dr('crash',m.t,.7)});
 }
 if(style=='piano'){
  const p=tr('acoustic_grand_piano',1.05),sh=fit(mel,60,91);
  for(const n of mel){const s=secAt(n.t),big=secs>1&&s%2==1,c=rich(chAt(n.t),K,style),q=clamp(n.p+sh,57,96);add(p,n.t,n.d*1.02,q,n.v+(big?.1:0));if(big&&(n.d>=.5))add(p,n.t+.004,n.d,q-12,n.v*.7);if(n.d>=1||n.t%2<E)add(p,n.t+.008,n.d,under({p:q},c),n.v*.55)}
  segs((c,q,nx)=>{const big=secAt(c.t)%2==1,r=put(c.r,33),P=[0,q.five,12,12+q.third,12+q.five,12+q.third,12,q.five],st=big?.25:.5,n=Math.round(c.len/st);for(let i=0;i<n;i++){const t=c.t+i*st;if(t>=end)break;add(p,t,Math.min(c.len-i*st+.08,2),r+P[i%8],(i?.42:.6)+(big?.05:0)+R()*.04)}if(big&&r-12>=24)add(p,c.t,c.len,r-12,.55)});
 }
 if(style=='orch'){
  const g=i=>secs==1?.85:.55+.45*Math.min(1,i/(secs-1)*1.15),sh=fit(mel,60,91),lv=t=>g(secAt(t)),full=t=>secs==1||secAt(t)>=Math.max(1,Math.floor(secs/2)),fin=t=>secs==1||secAt(t)==secs-1;
  const sc=(k,from)=>{for(const n of k.notes)n.v*=.45+.6*lv(n.t)};
  sc(lead('violin',.7,55,96,n=>secs==1||secAt(n.t)>0,{sh,pan:-.35,leg:1.03}));sc(lead('string_ensemble_1',.6,55,96,n=>full(n.t),{sh,pan:-.2,leg:1.02}));
  sc(lead(secs>1?'oboe':'flute',.75,58,91,n=>secs==1||secAt(n.t)==0,{sh,pan:.1,leg:1}));sc(lead('flute',.55,60,98,n=>full(n.t),{sh:sh+(fit(mel,60,91)<=0?12:0),pan:.05}));sc(lead('trumpet',.5,54,86,n=>fin(n.t),{pan:.3}));
  const hn=tr('french_horn',.6,.3),vc=tr('cello',.8,.35),cb=tr('contrabass',.8,.45),st=tr('string_ensemble_1',.5,.12),pz=tr('pizzicato_strings',.7,.05),hp=tr('orchestral_harp',.6,-.5),tp=tr('timpani',1.3,.1),tb=tr('trombone',.45,.4);let hv=null;
  segs((c,q,nx,i)=>{const v=lv(c.t),pc=[0,q.third,q.five].map(x=>x+c.r);pv=near(pc,53,70,pv);hv=near(pc,48,64,hv);const F=full(c.t);
   if(F||secAt(c.t)>0)pv.forEach(p=>add(st,c.t,c.len*1.02,p,.55*v));add(vc,c.t,c.len,put(c.r,36),.75*v);add(cb,c.t,c.len*.97,put(c.r,28),.7*v);
   if(F)hv.forEach(p=>add(hn,c.t,c.len*.98,p,.6*v));if(fin(c.t))near(pc,46,62).forEach(p=>add(tb,c.t,c.len*.95,p,.65*v));
   if(!F){const n=c.len*2;for(let k=0;k<n;k++)add(pz,c.t+k/2,.3,k%2?pv[k%pv.length]:put(c.r,48),k%2?.5:.65)}
   else{const n=c.len*4,up=[0,q.third,q.five,12,12+q.third,12+q.five,24,12+q.five];for(let k=0;k<n;k++)add(hp,c.t+k/4,.9,put(c.r,48)+up[k%8],.4)}});
  each((m,mi,k,f)=>{const c=chAt(m.t);if(full(m.t)){add(tp,m.t,1,put(c.r,40),.8*lv(m.t));if(mi%2)add(tp,m.t+m.len-.5,.5,put(c.r+7,40),.55)}if(mi&&isS(mi)){dr('crash',m.t,.35+.4*lv(m.t));if(full(m.t))dr('bass',m.t,.8)}if(f&&mi<nb-1&&full(ms[mi+1].t)){const n=8;for(let i=0;i<n;i++)add(tp,m.t+m.len-1+i/n,.2,put(chAt(m.t+m.len).r,40),.2+i*.07);dr('swell',m.t+m.len-Math.min(2,m.len),.5)}if(fin(m.t)&&k!=6)steps(m,[1,0,.4,.4,.7,0,.4,0],(t,v)=>dr('field',t,v*.3))});
 }
 if(style=='bossa'){
  lead('flute',.85,60,93,n=>secs<2||secAt(n.t)%2==0);if(secs>1)lead('tenor_sax',.7,46,77,n=>secAt(n.t)%2==1);
  const g=tr('acoustic_guitar_nylon',.95,-.2),b=tr('acoustic_bass',1.05,.05,.3),ep=tr('electric_piano_1',.3,.35);let ev=null;
  const GP={4:[[1,0,0,1,0,0,1,0,0,0,1,0,1,0,0,0],[0,0,1,0,0,0,1,0,0,1,0,0,1,0,0,0]],3:[[1,0,0,1,0,0,1,0,0,0,1,0]],6:[[1,0,0,0,1,0,0,0,1,0,1,0]]};
  each((m,mi,k,f)=>{const P=GP[k];steps(m,P[mi%P.length],t=>{const c=chAt(Math.min(end-.01,t+.25)),q=rich(c,K,style);pv=near([q.third,q.five,q.sev,q.nine??0].map(x=>x+c.r),52,71,pv);pv.forEach((p,i)=>add(g,t+i*.006,.42,p,.6+R()*.08))});
   if(k==4)for(let h=0;h<m.len-.1;h+=2){const c=chAt(m.t+h),r=put(c.r,31),q=rich(c,K,style);add(b,m.t+h,1.4,r,.85);add(b,m.t+h+1.5,.45,h%4?r+q.five-(r+q.five>45?12:0):r+q.five-(r+q.five>45?12:0),.7)}else{const c=chAt(m.t),r=put(c.r,31);add(b,m.t,1.4,r,.85);add(b,m.t+1.5,1.2,r+7-(r>38?12:0),.7)}
   for(let i=0;i<m.len*4;i++)dr('shaker',m.t+i/4,i%4==0?.42:i%2?.2:.3);steps(m,k==4?(mi%2?[0,0,1,0,0,0,1,0,0,0,0,0,0,0,0,0]:[1,0,0,0,0,0,1,0,0,0,0,0,1,0,0,0]):[1,0,0,1,0,0,1,0,0,0,0,0],t=>dr('rim',t,.5));steps(m,k==6?[1,0,0,0,0,.6]:[1,0,0,.6],(t,v)=>dr('kick',t,v*.36))});
  segs((c,q)=>{if(secAt(c.t)%2){ev=near([q.third,q.sev,q.nine??q.five].map(x=>x+c.r),60,77,ev);ev.forEach(p=>add(ep,c.t,c.len*.95,p,.5))}});
 }
 if(style=='lofi'){
  lead('electric_piano_1',.75,60,88,n=>secs<2||secAt(n.t)%2==0,{pan:.12});if(secs>1)lead('vibraphone',.75,58,89,n=>secAt(n.t)%2==1,{pan:.15});
  const e=tr('electric_piano_1',.6,-.15),b=tr('electric_bass_finger',1.1,0,.2),gt=tr('electric_guitar_jazz',.4,.4);
  segs((c,q,nx,i)=>{pv=near([q.third,q.five,q.sev,q.nine??0].map(x=>x+c.r),52,70,pv);pv.forEach((p,j)=>add(e,c.t+j*.03,c.len*.92,p,.5));const r=put(c.r,28);add(b,c.t,Math.min(1.3,c.len),r,.8);if(c.len>=2){add(b,c.t+1.5,.4,i%2?r+q.five:r,.62)}if(i%4==3){const n=[q.nine??q.five,q.five,q.third];n.forEach((x,j)=>add(gt,c.t+c.len-1.5+j*.5,.6,put(c.r+x,57),.5))}});
  each((m,mi,k,f)=>{const n=m.len*2;for(let i=0;i<n;i++)dr('hat',m.t+i/2+.012,i%2?.26:.36);if(k==4){steps(m,mi%2?[1,0,0,0,0,0,0,.6,0,0,1,0,0,0,0,0]:[1,0,0,0,0,0,0,0,0,0,.9,0,0,0,0,0],(t,v)=>dr('kick',t,v*.8));steps(m,[0,0,0,0,1,0,0,0],(t,v)=>dr('snare',t+.02,.52))}else{dr('kick',m.t,.8);dr('snare',m.t+(k==6?1.5:2),.5);if(mi%2)dr('kick',m.t+m.len-.5,.5)}});
 }
 if(style=='chip'){
  const sh=fit(mel,60,90),a=tr('sq25',.5),h=tr('sq50',.26,.3),ar=tr('sq12',.22,-.3),b=tr('tri',.85);
  for(const n of mel){const p=clamp(n.p+sh,57,96);add(a,n.t,n.d*.92,p,n.v);if(secAt(n.t)%2==1||secs<2)add(h,n.t,n.d*.9,under({p},rich(chAt(n.t),K,style)),n.v*.8)}
  segs((c,q)=>{const n=Math.round(c.len*4),P=[0,q.third,q.five,12];for(let i=0;i<n;i++)add(ar,c.t+i/4,.22,put(c.r,60)+P[i%4],.6);for(let i=0;i<c.len*2;i++)add(b,c.t+i/2,.42,put(c.r,36)+(i%2?12:0),.8)});
  each((m,mi,k,f)=>{for(let i=0;i<m.len*2;i++){const t=m.t+i/2;if(k==6?i%6==0:i%4==0)dr('ckick',t,.8);if(k==6?i%6==3:i%4==2)dr('cnoise',t,.6);dr('chat',t,.25);dr('chat',t+.25,.15)}if(f)for(let i=0;i<4;i++)dr('cnoise',m.t+m.len-1+i/4,.35+i*.08)});
 }
 if(style=='box'){
  const k=tr('music_box',1),g=tr('glockenspiel',.22,.3),sh=fit(mel,72,98);for(const n of mel){const p=clamp(n.p+sh,68,103);add(k,n.t,Math.max(n.d,1.5),p,n.v);if(secAt(n.t)%2==1)add(g,n.t,1,p,n.v*.6)}
  segs((c,q)=>{const P=[0,q.five,12,12+q.third],n=Math.round(c.len*2);for(let i=0;i<n;i++)add(k,c.t+i/2,1.6,put(c.r,60)+P[i%4],i?.32:.42)});
 }
 for(const k of Object.values(T)){if(style=='chip'&&k.role=='반주')k.role=k.inst=='sq25'?'멜로디':k.inst=='sq50'?'멜로디 화음':'반주';if(style=='piano'||style=='box')k.role=k.inst=='glockenspiel'?'멜로디':'연주';if(Math.abs(k.pan)==.8)k.role=k.pan<0?'왼쪽 반주':'오른쪽 반주';if(k.key=='distortion_guitar0.01')k.role='낮은 멜로디'}
 // 직접 추가한 악기
 const mix=opt.mix||{},RG=opt.range||{},rg=i=>RG[i]||[36,96];
 for(const x of mix.add||[]){if(x.role=='drum'){each((m,mi,k,f)=>{const n=Math.round(m.len*2);for(let i=0;i<n;i++){const t=m.t+i/2;dr('hat',t,i%2?.35:.5);if(k==6?i%6==0:k==3?i==0:i%4==0)dr('kick',t,.85);if(k==6?i%6==3:k==3?i==2||i==4:i%4==2)dr('snare',t,k==3?.4:.7)}if(isS(mi))dr('crash',m.t,.5);if(f)dr('snare',m.t+m.len-.25,.55)});continue}
  const [lo,hi]=rg(x.inst),k=T['add'+x.id]={key:'add'+x.id,inst:x.inst,gain:.75,pan:x.role=='bass'||x.role=='mel'?0:(x.id%2?-.3:.3),rev:1,role:{mel:'멜로디',low:'낮은 멜로디',pad:'긴 화음',arp:'펼친 화음',beat:'박자 화음',bass:'베이스'}[x.role],add:x,notes:[]};let v=null;
  if(x.role=='mel'||x.role=='low'){const sh=fit(mel,x.role=='low'?lo:Math.max(lo,55),x.role=='low'?Math.min(hi,72):hi);for(const n of mel)add(k,n.t+(n.dt||0),(n.d-(n.dt||0))*.97,clamp(n.p+sh,lo,Math.max(hi,lo+11)),n.v*.95)}
  else if(x.role=='bass')segs(c=>{for(let t=0;t<c.len-.05;t+=2)add(k,c.t+t,Math.min(2,c.len-t)*.92,put(c.r,Math.max(28,Math.min(lo,60))),.8)});
  else{const a=Math.max(lo,Math.min(55,hi-19)),b=Math.min(hi+3,a+19);segs((c,q)=>{v=near([0,q.third,q.five].map(y=>y+c.r),a,b,v);if(!v.length)return;if(x.role=='pad')v.forEach(p=>add(k,c.t,c.len*1.01,p,.55));else if(x.role=='beat')for(let t=0;t<c.len-.05;t++)v.forEach(p=>add(k,c.t+t,.4,p,t%2?.62:.5));else{const o=[...v,v[1]??v[0]];for(let i=0;i<c.len*2-.1;i++)add(k,c.t+i/2,.6,o[i%o.length],i?.5:.6)}})}}
 // 끝맺음
 let total=end;
 if(style!='raw'&&last){const t=end,L=4,r=put(K.r,36),mi3=K.minor?3:4,F={jazz:[['acoustic_grand_piano',-.25,[mi3+24,33,26,31]],['acoustic_bass',0,[0]]],funk:[['clavinet',-.4,[mi3+24,34]],['slap_bass_1',0,[0]],['brass_section',.15,[24,24+mi3,31]]],punk:[['distortion_guitar',-.8,[0,7,12]],['distortion_guitar',.8,[0,7,12]],['electric_bass_pick',0,[-12]]],piano:[['acoustic_grand_piano',0,[-0,12,19,24+mi3,31,36]]],orch:[['string_ensemble_1',.12,[12,19,24,24+mi3,31]],['french_horn',.3,[12,19,12+mi3]],['contrabass',.45,[-0]],['violin',-.35,[36]],['timpani',.1,[put(K.r,40)-r]]],bossa:[['acoustic_guitar_nylon',-.2,[12,19,24+mi3,26]],['acoustic_bass',.05,[0]],['flute',0,[36]]],lofi:[['electric_piano_1',-.15,[12,19,24+mi3,26]],['electric_bass_finger',0,[0]]],chip:[['sq25',0,[36]],['sq12',-.3,[24+mi3]],['tri',0,[0]]],box:[['music_box',0,[24,31,36+mi3,48]]]}[style];
  for(const [i,pan,ps] of F||[]){const k=T[i+pan]||(T[i+pan]={key:i+pan,inst:i,gain:.6,pan,rev:1,role:'마무리',notes:[]});ps.forEach((x,j)=>add(k,t+(['piano','box','bossa','lofi'].includes(style)?j*.07:0),L*.85,r+x,.62))}
  if(!['piano','box'].includes(style)){if(style=='chip')dr('ckick',t,.8);else{dr('kick',t,.7);dr(style=='bossa'||style=='lofi'?'ride':'crash',t,.5)}}for(const x of mix.add||[]){const k=T['add'+x.id];if(k)add(k,t,L*.8,clamp(r+(x.role=='bass'?0:24),...rg(x.inst)),.6)}total=end+L}
 const sw=STY[style].swing,w=t=>{if(sw==.5)return t;const b=Math.floor(t+1e-6),f=t-b;if(Math.abs(f-1/3)<.02||Math.abs(f-2/3)<.02)return t;return b+(f<=.5?f*2*sw:sw+(f-.5)*2*(1-sw))};
 const tracks=Object.values(T).filter(k=>k.notes.length);if(sw!=.5&&S.measures.every(m=>kind(m)!=6)){for(const k of tracks)for(const n of k.notes){const a=w(n.t),b=w(n.t+n.d);n.t=a;n.d=Math.max(.05,b-a)}for(const d of drums)d.t=w(d.t)}
 // 악기 바꾸기, 끄기, 세기
 const ov=mix.ov||{},D=ov.drums||{},rows=tracks.map(k=>({key:k.key,base:k.inst,role:k.role,add:k.add}));
 for(const k of tracks){const o=ov[k.key]||{};k.vol=o.vol??1;k.off=!!o.off;k.gain*=k.vol;if(o.inst&&o.inst!=k.inst){k.inst=o.inst;const [lo,hi]=rg(o.inst),sh=fit(k.notes,lo,hi);for(const n of k.notes)n.p=clamp(n.p+sh,lo,Math.max(hi,lo+11))}}
 return {style,rows,hasDrums:drums.length>0,tracks:tracks.filter(k=>!k.off&&k.vol>0),drums:D.off?[]:drums.filter(d=>d.v>0),drumVol:D.vol??1,beats:total,rev:STY[style].rev};
}
return {analyze,make,STY};
})();
if(typeof module!='undefined')module.exports=ARR;
