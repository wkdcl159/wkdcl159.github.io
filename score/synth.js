/* 편곡을 소리로 만들기, MP3/WAV/MIDI 저장 */
const SYN=(()=>{
const SR=44100,HOLD=new Set('tenor_sax alto_sax trumpet trombone brass_section french_horn flute clarinet oboe violin string_ensemble_1 cello contrabass distortion_guitar drawbar_organ accordion harmonica church_organ overdriven_guitar viola choir_aahs synth_strings_1 tuba muted_trumpet soprano_sax baritone_sax bassoon piccolo shakuhachi pan_flute'.split(' '));
const R={acoustic_grand_piano:[24,104,4],electric_piano_1:[36,92,5],acoustic_bass:[28,60,4],electric_bass_finger:[28,60,4],slap_bass_1:[28,60,4],electric_bass_pick:[28,60,4],tenor_sax:[46,82,4],alto_sax:[52,86,4],trumpet:[54,88,4],trombone:[40,72,4],brass_section:[43,86,4],french_horn:[38,76,4],flute:[60,96,4],oboe:[58,90,5],violin:[55,100,4],string_ensemble_1:[36,96,4],cello:[36,72,4],contrabass:[28,55,4],pizzicato_strings:[36,88,5],orchestral_harp:[36,96,5],timpani:[36,57,5],acoustic_guitar_nylon:[40,84,4],electric_guitar_jazz:[40,84,4],electric_guitar_muted:[40,80,5],distortion_guitar:[38,80,4],clavinet:[40,84,5],music_box:[60,103,5],vibraphone:[53,89,5],glockenspiel:[72,103,6],harpsichord:[36,88,5],celesta:[60,100,6],marimba:[45,90,5],xylophone:[65,101,6],drawbar_organ:[36,90,6],church_organ:[36,90,6],accordion:[48,90,6],harmonica:[60,90,5],acoustic_guitar_steel:[40,84,4],electric_guitar_clean:[40,84,4],overdriven_guitar:[40,84,4],viola:[48,84,4],choir_aahs:[43,84,5],synth_strings_1:[36,90,6],tuba:[28,58,5],muted_trumpet:[55,85,5],soprano_sax:[56,88,4],baritone_sax:[36,68,4],bassoon:[34,70,4],clarinet:[50,90,5],piccolo:[74,104,5],shakuhachi:[55,90,5],pan_flute:[60,96,6],banjo:[48,84,4],koto:[43,88,5],kalimba:[60,90,5],steel_drums:[52,88,4],tubular_bells:[60,79,4],fretless_bass:[28,60,4],synth_bass_1:[28,60,4]};
const LV={acoustic_grand_piano:1.5,electric_piano_1:1,clavinet:1,distortion_guitar:.85,electric_guitar_muted:1.1,music_box:1.5,pizzicato_strings:1.3,orchestral_harp:1.2,timpani:1.4,acoustic_bass:1.5,contrabass:.9,tenor_sax:1,alto_sax:1.15,flute:.85,trombone:1,trumpet:1.4,cello:1.7,contrabass:1.6,french_horn:1.5,string_ensemble_1:1.6,violin:1.4,brass_section:1.35,electric_bass_finger:1.4,electric_bass_pick:1.4,slap_bass_1:1.25,vibraphone:1.4,glockenspiel:2,oboe:1.1,accordion:1.79,acoustic_guitar_steel:1.35,banjo:1.92,baritone_sax:1.19,bassoon:1.50,celesta:1.28,choir_aahs:1.92,church_organ:1.19,clarinet:0.81,drawbar_organ:1.35,electric_guitar_clean:1.43,fretless_bass:1.21,harmonica:1.32,harpsichord:1.19,kalimba:2.40,koto:2.17,marimba:1.39,muted_trumpet:1.14,overdriven_guitar:0.94,pan_flute:0.93,piccolo:0.86,shakuhachi:0.77,soprano_sax:0.94,steel_drums:1.92,synth_bass_1:1.83,synth_strings_1:1.11,tuba:0.91,tubular_bells:1.32,viola:2.00,xylophone:2.40};
const GM={acoustic_grand_piano:0,electric_piano_1:4,clavinet:7,glockenspiel:9,music_box:10,vibraphone:11,acoustic_guitar_nylon:24,electric_guitar_jazz:26,electric_guitar_muted:28,distortion_guitar:30,acoustic_bass:32,electric_bass_finger:33,electric_bass_pick:34,slap_bass_1:36,violin:40,cello:42,contrabass:43,pizzicato_strings:45,orchestral_harp:46,timpani:47,string_ensemble_1:48,trumpet:56,trombone:57,french_horn:60,brass_section:61,alto_sax:65,tenor_sax:66,oboe:68,flute:73,sq12:80,sq25:80,sq50:80,tri:38,harpsichord:6,celesta:8,marimba:12,xylophone:13,tubular_bells:14,drawbar_organ:16,church_organ:19,accordion:21,harmonica:22,acoustic_guitar_steel:25,electric_guitar_clean:27,overdriven_guitar:29,fretless_bass:35,synth_bass_1:38,viola:41,synth_strings_1:50,choir_aahs:52,tuba:58,muted_trumpet:59,soprano_sax:64,baritone_sax:67,bassoon:70,clarinet:71,piccolo:72,pan_flute:75,shakuhachi:77,banjo:105,koto:107,kalimba:108,steel_drums:114};
const DM={kick:36,ckick:36,bass:35,snare:38,cnoise:38,brush:38,field:38,rim:37,hat:42,chat:42,open:46,foot:44,ride:51,crash:49,swell:55,tom:45,shaker:70};
const cache=new Map();let dctx=null;
function noise(seed){let s=seed;return()=>{s=Math.imul(s,1664525)+1013904223|0;return s/2147483648}}
function hold(ctx,b){ // 긴 음을 위해 가운데를 겹쳐 이어 붙이기
 const n=b.length,a=1.0*SR|0,z=Math.min(n-2000,2.95*SR|0),X=.35*SR|0,L=z-a;if(L<X*2)return b;const T=SR*10,o=ctx.createBuffer(b.numberOfChannels,T,SR);
 for(let c=0;c<b.numberOfChannels;c++){const s=b.getChannelData(c),d=o.getChannelData(c);d.set(s.subarray(0,z));let e=z;while(e<T){const st=e-X;for(let i=0;i<L&&st+i<T;i++){const k=i<X?i/X:1,v=s[a+i];d[st+i]=i<X?d[st+i]*Math.cos(k*Math.PI/2)+v*Math.sin(k*Math.PI/2):v}e=st+L}}
 return o}
async function sample(i,m){const k=i+'-'+m;if(!cache.has(k))cache.set(k,(async()=>{dctx||=new OfflineAudioContext(2,1,SR);let r;for(let t=0;;t++)try{r=await fetch('s/'+k+'.mp3');if(!r.ok)throw 0;break}catch(e){if(t>1)throw Error('악기 소리를 받지 못했어요. 인터넷 연결을 확인해 주세요')}
  const a=await r.arrayBuffer(),b=await new Promise((y,n)=>{const p=dctx.decodeAudioData(a,y,n);p&&p.catch&&p.catch(n)});return HOLD.has(i)?hold(dctx,b):b})().catch(e=>{cache.delete(k);throw e}));return cache.get(k)}
const pick=(i,p)=>{const [a,b,s]=R[i];return Math.max(a,Math.min(a+Math.floor((b-a)/s)*s,a+Math.round((p-a)/s)*s))};
/* 드럼 합성 */
const DR={};
function drum(ctx,k){if(DR[k])return DR[k];const L={kick:.45,ckick:.2,bass:1.4,snare:.35,brush:.3,field:.22,rim:.1,hat:.08,foot:.07,open:.45,ride:1.4,crash:2.6,swell:2,tom:.5,shaker:.09,cnoise:.16,chat:.04}[k],n=L*SR|0,b=ctx.createBuffer(1,n,SR),d=b.getChannelData(0),r=noise(k.length*7919+k.charCodeAt(0));
 let p=0,l=0,h=0,l2=0;const ME=[205.3,304.4,369.6,522.7,540,800],ph=ME.map(()=>0);const metal=f=>{let s=0;for(let i=0;i<6;i++){ph[i]+=ME[i]*f/SR;s+=ph[i]%1<.5?1:-1}return s/6};
 for(let i=0;i<n;i++){const t=i/SR,w=r(),e=q=>Math.exp(-t*q),fo=Math.min(1,(n-i)/400);let v=0;const hp=(x,c)=>{l+=(x-l)*c;return x-l},lp=(x,c)=>{l2+=(x-l2)*c;return l2};
  if(k=='kick'){p+=(48+120*e(38))/SR;v=Math.sin(p*6.283)*e(8.5)*1.1+w*e(300)*.35;v=Math.tanh(v*1.5)*.85}
  else if(k=='bass'){p+=(42+30*e(20))/SR;v=Math.sin(p*6.283)*e(3)+lp(w,.05)*e(12)*1.2}
  else if(k=='snare'){p+=(185+90*e(60))/SR;v=Math.sin(p*6.283)*e(22)*.55+hp(w,.25)*e(16)*.75+w*e(90)*.3}
  else if(k=='brush')v=hp(lp(w,.6),.2)*Math.min(1,t*60)*e(14)*.8;
  else if(k=='field'){p+=210/SR;v=Math.sin(p*6.283)*e(30)*.4+hp(w,.3)*e(24)*.7}
  else if(k=='rim'){p+=1720/SR;v=(Math.sin(p*6.283)*.6+Math.sin(p*6.283*.47)*.5)*e(75)+w*e(400)*.3}
  else if(k=='hat'||k=='foot'||k=='open')v=hp(metal(9)*.55+w*.6,.55)*e(k=='open'?8:k=='hat'?55:75)*.6;
  else if(k=='ride')v=hp(metal(7.3)*.4+w*.22,.6)*(e(3.2)*.5+e(30)*.7)*.7+Math.sin(t*6.283*5230)*e(6)*.05;
  else if(k=='crash')v=hp(metal(6.1)*.3+w*.7,.45)*(e(2)*.8+e(14)*.4)*.75;
  else if(k=='swell')v=hp(metal(6.1)*.3+w*.7,.45)*(t/L)**2.5*.8*Math.min(1,(n-i)/3000);
  else if(k=='tom'){p+=(95+70*e(18))/SR;v=Math.sin(p*6.283)*e(8)+w*e(80)*.15}
  else if(k=='shaker')v=hp(w,.7)*Math.sin(Math.min(1,t/L)*Math.PI)**1.5*.6;
  else if(k=='ckick'){p+=(60+500*e(45))/SR;v=(p%1<.5?p%1*4-1:3-p%1*4)*e(16)}
  else if(k=='cnoise'||k=='chat'){if(i%(k=='chat'?3:7)==0)h=w>0?.6:-.6;v=h*e(k=='chat'?90:22)}
  d[i]=v*fo}
 return DR[k]=b}
const DL={kick:.95,bass:.8,snare:.62,brush:.45,field:.5,rim:.45,hat:.3,foot:.24,open:.32,ride:.36,crash:.42,swell:.4,tom:.7,shaker:.32,ckick:.6,cnoise:.4,chat:.3},DP={hat:.25,open:.25,foot:.25,ride:-.3,crash:.3,shaker:.35,rim:-.15,tom:-.2};
const DG={jazz:.8,funk:.42,punk:.36,orch:.6,bossa:.5,lofi:.55,chip:.95};function wave(ctx,k){const N=48,re=new Float32Array(N),im=new Float32Array(N);const du={sq12:.125,sq25:.25,sq50:.5}[k];for(let n=1;n<N;n++)if(du){re[n]=2/(n*Math.PI)*Math.sin(2*Math.PI*n*du);im[n]=2/(n*Math.PI)*(1-Math.cos(2*Math.PI*n*du))}else if(n%2)im[n]=8/(Math.PI*Math.PI*n*n)*(n%4==1?1:-1);return ctx.createPeriodicWave(re,im,{disableNormalization:true})}
async function render(a,bpm,tp=0,prog){
 const B=60/bpm,need=new Set();for(const k of a.tracks)if(R[k.inst])for(const n of k.notes)need.add(k.inst+'|'+pick(k.inst,n.p+tp));
 const S={};let dn=0;const L=[...need];await Promise.all(Array.from({length:6},async()=>{while(L.length){const q=L.pop(),[i,m]=q.split('|');S[q]=await sample(i,+m);prog&&prog(++dn/need.size)}}));
 const len=a.beats*B+2.2,full=dctx||(dctx=new OfflineAudioContext(2,1,SR)),dry=full.createBuffer(2,Math.ceil(len*SR),SR),CH=16,nc=Math.ceil(len/CH);
 // 긴 곡은 16초씩 만들어 이어 붙인다
 for(let c=0;c<nc;c++){const t0=c*CH,inn=t=>t*B>=t0&&t*B<t0+CH,q={...a,tracks:a.tracks.map(k=>({...k,notes:k.notes.filter(n=>inn(n.t))})).filter(k=>k.notes.length),drums:a.drums.filter(h=>inn(h.t))};if(!q.tracks.length&&!q.drums.length)continue;
  let e=t0+2.8;for(const k of q.tracks)for(const n of k.notes)e=Math.max(e,(n.t+n.d)*B+.6);for(const h of q.drums)e=Math.max(e,h.t*B+2.7);const b=await part(q,B,tp,S,t0,Math.min(len,e+(a.rev?2.6:0))-t0);const o=t0*SR|0;for(let i=0;i<2;i++){const d=dry.getChannelData(i),x=b.getChannelData(i),m=Math.min(x.length,d.length-o);for(let j=0;j<m;j++)d[o+j]+=x[j]}
  prog&&prog(1+(c+1)/nc);await new Promise(r=>setTimeout(r))}
 return master(a,dry,len)}
const run=ctx=>new Promise((y,n)=>{ctx.oncomplete=e=>y(e.renderedBuffer);const p=ctx.startRendering();p&&p.catch&&p.catch(n)});
async function part(a,B,tp,S,T0,len){
 const ctx=new OfflineAudioContext(2,Math.max(1,Math.ceil(len*SR)),SR),mix=ctx.createGain();let out=mix;if(a.style=='lofi'){const f=ctx.createBiquadFilter();f.type='lowpass';f.frequency.value=5200;f.Q.value=.3;mix.connect(f);out=f}out.connect(ctx.destination);
 let rv=null;if(a.rev){const T=a.style=='orch'?2.6:a.style=='box'||a.style=='piano'?1.9:1.2,n=T*SR|0,ir=ctx.createBuffer(2,n,SR);for(let c=0;c<2;c++){const d=ir.getChannelData(c),r=noise(99+c);let l=0;for(let i=0;i<n;i++){const t=i/n;l+=(r()-l)*(.75-.6*t);d[i]=i<700?0:l*Math.exp(-5.5*t)}}rv=ctx.createConvolver();rv.buffer=ir;const g=ctx.createGain();g.gain.value=a.rev*1.5;rv.connect(g);g.connect(mix)}
 const pan=(g,p)=>{if(!p||!ctx.createStereoPanner)return g;const s=ctx.createStereoPanner();s.pan.value=p;g.connect(s);return s};
 for(const k of a.tracks){const g=ctx.createGain();g.gain.value=k.gain*(LV[k.inst]||1);let o=g;if(/^(distortion|overdriven)/.test(k.inst)){const f=ctx.createBiquadFilter();f.type='lowpass';f.frequency.value=5000;g.connect(f);o=f}o=pan(o,k.pan);o.connect(mix);if(rv&&k.rev){const s=ctx.createGain();s.gain.value=k.rev;o.connect(s);s.connect(rv)}
  const H=HOLD.has(k.inst),chip=!R[k.inst],W=chip?wave(ctx,k.inst):null;
  for(const n of k.notes){const t=n.t*B-T0+.03,d=Math.max(.04,n.d*B),p=n.p+tp,e=ctx.createGain();let s;const v=chip?n.v*.32:n.v*n.v*1.5;
   if(chip){s=ctx.createOscillator();s.setPeriodicWave(W);s.frequency.value=440*2**((p-69)/12);e.gain.setValueAtTime(0,t);e.gain.linearRampToValueAtTime(v,t+.004);e.gain.setValueAtTime(v,Math.max(t+.004,t+d-.012));e.gain.linearRampToValueAtTime(0,t+d+.004);s.connect(e);e.connect(g);s.start(t);s.stop(t+d+.02);continue}
   const m=pick(k.inst,p);s=ctx.createBufferSource();s.buffer=S[k.inst+'|'+m];s.playbackRate.value=2**((p-m)/12);
   const rel=H?.09:k.inst=='acoustic_grand_piano'?.22:/orchestral_harp|bells|celesta|kalimba|steel_d|marimba|koto|box|glock|vibra|timp|pizz/.test(k.inst)?.5:.07,at=H&&d>.25?.018:.002;
   e.gain.setValueAtTime(0,t);e.gain.linearRampToValueAtTime(v,t+at);if(H&&d>.7){e.gain.linearRampToValueAtTime(v*.82,t+d*.4);e.gain.linearRampToValueAtTime(v*.95,t+d)}else e.gain.setValueAtTime(v,t+Math.max(at,d));e.gain.setTargetAtTime(0,t+Math.max(at,d),rel/3);s.connect(e);e.connect(g);s.start(t,0);s.stop(t+d+rel*2)}}
 const dg={};for(const h of a.drums){if(!dg[h.k]){const g=ctx.createGain();g.gain.value=DL[h.k]*(DG[a.style]||.5)*(a.drumVol??1);const o=pan(g,DP[h.k]||0);o.connect(mix);if(rv){const s=ctx.createGain();s.gain.value=/kick/.test(h.k)?.05:.5;o.connect(s);s.connect(rv)}dg[h.k]=g}const s=ctx.createBufferSource(),e=ctx.createGain();s.buffer=drum(ctx,h.k);e.gain.value=h.v;s.connect(e);e.connect(dg[h.k]);s.start(h.t*B-T0+.03)}
 return run(ctx)}
async function master(a,dry,len){
 const ctx=new OfflineAudioContext(2,dry.length,SR),src=ctx.createBufferSource(),cp=ctx.createDynamicsCompressor();cp.threshold.value=-16;cp.ratio.value=3;cp.attack.value=.008;cp.release.value=.18;src.buffer=dry;if(a.rawLevel)src.connect(ctx.destination);else{src.connect(cp);cp.connect(ctx.destination)}src.start(0);
 if(a.style=='lofi'){const n=SR*4,b=ctx.createBuffer(1,n,SR),d=b.getChannelData(0),r=noise(5);let l=0;for(let i=0;i<n;i++){l+=(r()-l)*.2;d[i]=l*.012;if(r()>.99985)d[i]+=r()*.12}const s=ctx.createBufferSource();s.buffer=b;s.loop=true;s.connect(cp);s.start(0);s.stop(len-1)}
 const buf=await run(ctx);
 let mx=0,sq=0;for(let c=0;c<2;c++){const d=buf.getChannelData(c);for(let i=0;i<d.length;i++){const v=Math.abs(d[i]);sq+=v*v;if(v>mx)mx=v}}const rm=Math.sqrt(sq/buf.length/2);const G=a.rawLevel?1:mx?Math.min(.14/rm,2.2/mx):1,fade=SR*1.2;for(let c=0;c<2;c++){const d=buf.getChannelData(c);for(let i=0;i<d.length;i++){let v=d[i]*G*Math.min(1,(d.length-i)/fade),q=Math.abs(v);if(q>.7)v=Math.sign(v)*(.7+.27*Math.tanh((q-.7)/.27));d[i]=v}}
 return buf;
}
const i16=b=>[0,1].map(c=>{const d=b.getChannelData(c),o=new Int16Array(d.length);for(let i=0;i<d.length;i++)o[i]=Math.max(-1,Math.min(1,d[i]))*32767;return o});
function wav(b){const [l,r]=i16(b),n=l.length,a=new ArrayBuffer(44+n*4),v=new DataView(a),s=(o,t)=>[...t].forEach((c,i)=>v.setUint8(o+i,c.charCodeAt(0)));s(0,'RIFF');v.setUint32(4,36+n*4,true);s(8,'WAVEfmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,2,true);v.setUint32(24,SR,true);v.setUint32(28,SR*4,true);v.setUint16(32,4,true);v.setUint16(34,16,true);s(36,'data');v.setUint32(40,n*4,true);const q=new Int16Array(a,44);for(let i=0;i<n;i++){q[2*i]=l[i];q[2*i+1]=r[i]}return new Blob([a],{type:'audio/wav'})}
async function mp3(b,prog){if(!window.lamejs)await new Promise((y,n)=>{const s=document.createElement('script');s.src='lib/lamejs.iife.js';s.onload=y;s.onerror=()=>n(Error('MP3 도구를 받지 못했어요'));document.head.append(s)});
 const [l,r]=i16(b),e=new lamejs.Mp3Encoder(2,SR,192),o=[];let t=performance.now();for(let i=0;i<l.length;i+=1152){const q=e.encodeBuffer(l.subarray(i,i+1152),r.subarray(i,i+1152));if(q.length)o.push(new Uint8Array(q));if(performance.now()-t>60){prog&&prog(i/l.length);await new Promise(y=>setTimeout(y));t=performance.now()}}const q=e.flush();if(q.length)o.push(new Uint8Array(q));return new Blob(o,{type:'audio/mpeg'})}
function midi(a,bpm,tp=0){const P=480,vl=n=>{const o=[n&127];while(n>>=7)o.unshift(n&127|128);return o},ch=(id,d)=>[...id].map(c=>c.charCodeAt(0)).concat([d.length>>>24,d.length>>16&255,d.length>>8&255,d.length&255],d),us=Math.round(6e7/bpm),T=[[0,255,81,3,us>>16&255,us>>8&255,us&255,0,255,47,0]];
 const tk=(c,pg,ev)=>{ev.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);const d=pg==null?[]:[0,192|c,pg];let l=0;for(const [t,,...m] of ev){d.push(...vl(t-l),...m);l=t}d.push(0,255,47,0);T.push(d)};
 const CN=new Map();a.tracks.forEach(k=>{if(!CN.has(k.inst))CN.set(k.inst,CN.size);const i=CN.get(k.inst),c=i%15<9?i%15:i%15+1,ev=[];for(const n of k.notes){const p=Math.max(0,Math.min(127,n.p+tp)),s=Math.round(n.t*P),e=Math.max(s+10,Math.round((n.t+n.d)*P));ev.push([s,1,144|c,p,Math.max(1,Math.min(127,Math.round((n.v*110+10)*(k.vol??1))))],[e,0,128|c,p,0])}tk(c,GM[k.inst]||0,ev)});
 if(a.drums.length)tk(9,null,a.drums.flatMap(h=>{const s=Math.round(h.t*P);return [[s,1,153,DM[h.k],Math.max(1,Math.min(127,Math.round((h.v*100+20)*(a.drumVol??1))))],[s+60,0,137,DM[h.k],0]]}));
 return new Blob([new Uint8Array([...ch('MThd',[0,1,0,T.length,P>>8,P&255]),...T.flatMap(d=>ch('MTrk',d))])],{type:'audio/midi'})}
return {render,wav,mp3,midi,R};
})();
