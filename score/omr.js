/* 악보 그림을 음표로 읽기. 그림(회색조) -> {beats, notes[], measures[]} */
const OMR=(()=>{
const D=10,NC=25;
const C={fill:0,half:1,whole:2,sharp:3,flat:4,nat:5,g:6,f:7,r4:8,r8:9,r16:10,rh:11,rw:12,fl8:13,fl16:14,dot:15,t3:16,n2:17,n3:18,n4:19,n6:20,n8:21,n9:22,n1:23,c:24};
let W=null;
const tick=()=>new Promise(r=>setTimeout(r));
/* ---------- 신경망 ---------- */
async function load(base=''){
 if(W)return;const [j,b]=await Promise.all([fetch(base+'model.json').then(r=>r.json()),fetch(base+'model.bin').then(r=>r.arrayBuffer())]);
 const u=new Uint16Array(b),f=new Float32Array(u.length);
 for(let i=0;i<u.length;i++){const h=u[i],s=h>>15?-1:1,e=h>>10&31,m=h&1023;f[i]=e?s*2**(e-15)*(1+m/1024):s*2**-14*(m/1024)}
 await tf.ready();try{tf.env().set('WEBGL_DELETE_TEXTURE_THRESHOLD',8e7)}catch{}const w={};let o=0;for(const [n,sh] of j){const k=sh.reduce((a,b)=>a*b,1);w[n]=tf.tensor(f.slice(o,o+k),sh);o+=k}W=w;
}
function net(x){
 const c=(t,n,s=1,d=1)=>{const k=W[n+'.w'].shape[0];return tf.relu(tf.add(tf.conv2d(t,W[n+'.w'],s,(k>>1)*d,'NHWC',d,'floor'),W[n+'.b']))};
 const up=t=>tf.image.resizeNearestNeighbor(t,[t.shape[1]*2,t.shape[2]*2]),cat=(a,b)=>tf.concat([a,b],3);
 const a=c(c(x,'a',2),'a2'),b=c(c(a,'b',2),'b2'),e=c(c(c(b,'c',2),'c2'),'c3'),d=c(c(c(e,'d',2),'d2'),'d3',1,2);
 const u3=c(cat(up(d),e),'u3'),u2=c(cat(up(u3),b),'u2'),u1=c(cat(up(u2),a),'u1');
 return tf.sigmoid(tf.add(tf.conv2d(u1,W['o.w'],1,0),W['o.b']));
}
async function infer(im,w,h,prog){ // -> planes[NC+4] at half resolution
 if(typeof OMR_INFER!='undefined')return OMR_INFER(im,w,h);
 const w2=Math.ceil(w/16)*16,h2=Math.ceil(h/16)*16,ow=w2/2,oh=h2/2,N=NC+4,P=Array.from({length:N},()=>new Float32Array(ow*oh)),T=512,ov=48,co=T-2*ov; // 조각 크기를 고정해야 그래픽 메모리가 늘지 않는다
 const nx=Math.max(1,Math.ceil((w2-2*ov)/co)),ny=Math.max(1,Math.ceil((h2-2*ov)/co)),buf=new Float32Array(T*T);let k=0;
 for(let b=0;b<ny;b++)for(let a=0;a<nx;a++){const x0=a*co,y0=b*co;buf.fill(0);for(let j=0;j<T&&y0+j<h;j++)if(x0<w)buf.set(im.subarray((y0+j)*w+x0,(y0+j)*w+Math.min(w,x0+T)),j*T);
  const out=tf.tidy(()=>net(tf.tensor4d(buf,[1,T,T,1]))),d=await out.data();out.dispose();
  const xa=(a?ov:0)/2,xb=Math.min((a==nx-1?T:T-ov)/2,ow-x0/2),ya=(b?ov:0)/2,yb=Math.min((b==ny-1?T:T-ov)/2,oh-y0/2);
  for(let j=ya;j<yb;j++)for(let i=xa;i<xb;i++){const q=(j*T/2+i)*N,o=(j+y0/2)*ow+i+x0/2;for(let k=0;k<N;k++)P[k][o]=d[q+k]}
  prog&&prog(++k/(nx*ny));await tick()}
 return {P,w:ow,h:oh};
}
/* ---------- 그림 다듬기 ---------- */
function ink(g,w,h){ // 배경 밝기로 나눠 0..1 잉크로
 const B=Math.max(16,Math.round(Math.max(w,h)/48)),bw=Math.ceil(w/B),bh=Math.ceil(h/B),bg=new Float32Array(bw*bh);
 let mean=0;for(let i=0;i<w*h;i+=7)mean+=g[i];mean/=Math.ceil(w*h/7);if(mean<100)for(let i=0;i<w*h;i++)g[i]=255-g[i];
 for(let j=0;j<bh;j++)for(let i=0;i<bw;i++){const H=new Uint32Array(64);let n=0;for(let y=j*B;y<Math.min(h,j*B+B);y+=2)for(let x=i*B;x<Math.min(w,i*B+B);x+=2){H[g[y*w+x]>>2]++;n++}let s=0,k=63;for(;k>0;k--){s+=H[k];if(s>n*.2)break}bg[j*bw+i]=k*4+3}
 const b2=new Float32Array(bw*bh);for(let j=0;j<bh;j++)for(let i=0;i<bw;i++){let s=0,n=0,mx=0;for(let a=-1;a<2;a++)for(let b=-1;b<2;b++){const y=j+a,x=i+b;if(y>=0&&x>=0&&y<bh&&x<bw){s+=bg[y*bw+x];n++;mx=Math.max(mx,bg[y*bw+x])}}b2[j*bw+i]=Math.max(40,(s/n+mx)/2)}
 const o=new Float32Array(w*h),H=new Uint32Array(101);
 for(let y=0;y<h;y++){const fy=Math.max(0,Math.min(bh-1.001,y/B-.5)),j=fy|0,v=fy-j,j2=Math.min(bh-1,j+1);for(let x=0;x<w;x++){const fx=Math.max(0,Math.min(bw-1.001,x/B-.5)),i=fx|0,u=fx-i,i2=Math.min(bw-1,i+1);
  const b=(b2[j*bw+i]*(1-u)+b2[j*bw+i2]*u)*(1-v)+(b2[j2*bw+i]*(1-u)+b2[j2*bw+i2]*u)*v;const k=Math.max(0,Math.min(1,1-g[y*w+x]/b));o[y*w+x]=k;H[k*100|0]++}}
 let t=0,k=100;for(;k>30;k--){t+=H[k];if(t>w*h*.01)break}const m=Math.max(.3,k/100);for(let i=0;i<o.length;i++){const v=(o[i]/m-.08)/.9;o[i]=v<0?0:v>1?1:v}
 return o;
}
function spacing(o,w,h){ // 오선 간격
 const H=new Float32Array(200),st=Math.max(1,w/500|0);
 for(let x=0;x<w;x+=st){let runs=[],c=o[x]>.42,l=0;for(let y=0;y<h;y++){const v=o[y*w+x]>.42;if(v==c)l++;else{runs.push(l);c=v;l=1}}
  const s=o[x]>.42?0:1; // runs[s], runs[s+2].. 는 검은 줄
  for(let i=s;i+4<runs.length;i+=2){const a=runs[i]+runs[i+1],b=runs[i+2]+runs[i+3];if(a<200&&Math.abs(a-b)<=Math.max(1,a*.08)&&runs[i]<a*.4&&runs[i+2]<a*.4)H[a]++}}
 let bi=0,bv=0;for(let i=4;i<199;i++){const v=H[i-1]+H[i]*1.01+H[i+1];if(v>bv){bv=v;bi=i}}
 if(bv<20)return 0;return (H[bi-1]*(bi-1)+H[bi]*bi+H[bi+1]*(bi+1))/(H[bi-1]+H[bi]+H[bi+1]);
}
function skew(o,w,h,sp){ // 기울기(라디안)
 const s=Math.max(1,sp/4),W2=w/s|0,H2=h/s|0;let best=0,bv=-1;
 const pts=[];for(let y=0;y<H2;y++)for(let x=0;x<W2;x+=2)if(o[(y*s|0)*w+(x*s|0)]>.42)pts.push(x-W2/2,y);
 const f=a=>{const t=Math.tan(a),b=new Float32Array(H2*2+600);for(let i=0;i<pts.length;i+=2){const v=pts[i+1]-pts[i]*t+300;if(v>=0&&v<b.length-1){const k=v|0;b[k]+=1-(v-k);b[k+1]+=v-k}}let r=0;for(const v of b)r+=v*v;return r};
 for(let d=-5;d<=5;d+=.25){const v=f(d*Math.PI/180);if(v>bv){bv=v;best=d}}
 const c=best;for(let d=c-.25;d<=c+.25;d+=.05){const v=f(d*Math.PI/180);if(v>bv){bv=v;best=d}}
 return Math.abs(best)<.06?0:best*Math.PI/180;
}
function resample(o,w,h,sc,a){ // 간격을 10픽셀로, 기울기 펴기
 while(sc<.55){const w2=w>>1,h2=h>>1,q=new Float32Array(w2*h2);for(let y=0;y<h2;y++)for(let x=0;x<w2;x++){const i=2*y*w+2*x;q[y*w2+x]=(o[i]+o[i+1]+o[i+w]+o[i+w+1])/4}o=q;w=w2;h=h2;sc*=2}
 if(sc<.95){const r=.6*(1/sc-1),k=Math.min(.24,r*.3);for(const st of [1,w]){const q=o.slice();for(let i=st;i<o.length-st;i++)q[i]=o[i]*(1-2*k)+k*(o[i-st]+o[i+st]);o=q}}
 const W2=Math.round(w*sc),H2=Math.round(h*sc),q=new Float32Array(W2*H2),c=Math.cos(a)/sc,s=Math.sin(a)/sc;
 const map=(x,y)=>[(x-W2/2)*c-(y-H2/2)*s+w/2,(x-W2/2)*s+(y-H2/2)*c+h/2];
 for(let y=0;y<H2;y++)for(let x=0;x<W2;x++){const u=(x-W2/2+.5)*c-(y-H2/2+.5)*s+w/2-.5,v=(x-W2/2+.5)*s+(y-H2/2+.5)*c+h/2-.5,i=Math.floor(u),j=Math.floor(v);if(i<0||j<0||i>=w-1||j>=h-1)continue;const fu=u-i,fv=v-j,k=j*w+i;q[y*W2+x]=(o[k]*(1-fu)+o[k+1]*fu)*(1-fv)+(o[k+w]*(1-fu)+o[k+w+1]*fu)*fv}
 return {o:q,w:W2,h:H2,map};
}
/* ---------- 오선 찾기 ---------- */
function staves(o,w,h){
 const ST=20,n=Math.ceil(w/ST),S=new Float32Array(n*h);
 for(let y=0;y<h;y++)for(let i=0;i<n;i++){let s=0,c=0;for(let x=i*ST-10;x<i*ST+ST+10;x++)if(x>=0&&x<w){s+=o[y*w+x];c++}S[y*n+i]=s/c}
 const at=(y,i)=>{y=Math.max(0,Math.min(h-1.01,y));const j=y|0,f=y-j;return S[j*n+i]*(1-f)+S[Math.min(h-1,j+1)*n+i]*f};
 const comb=(y,i,sp)=>{let lo=9,s=0;for(let k=-2;k<=2;k++){const v=Math.max(at(y+k*sp-.5,i),at(y+k*sp+.5,i),at(y+k*sp,i)),g=Math.min(at(y+(k-.5)*sp,i),at(y+(k+.5)*sp,i)),d=v-g;s+=d;if(d<lo)lo=d}return s/5*.6+lo*.4};
 const T=new Float32Array(n*h);for(let y=22;y<h-22;y++)for(let i=0;i<n;i++)T[y*n+i]=comb(y,i,D);
 const R=new Float32Array(h);for(let y=22;y<h-22;y++){let s=0;for(let i=0;i<n;i++){let m=0;for(let k=-2;k<=2;k++)m=Math.max(m,T[(y+k)*n+i]||0);if(m>.04)s+=Math.min(m,.5)}R[y]=s}
 const out=[],used=new Uint8Array(h),ord=[...R.keys()].sort((a,b)=>R[b]-R[a]||0),mx=R[ord[0]];
 for(const y of ord){if(R[y]<Math.max(.5,mx*.07))break;if(used[y])continue;for(let k=-3;k<=3;k++)if(y+k>=0&&y+k<h)used[y+k]=1;
  let lo=y,hi=y;while(hi+1<h&&R[hi+1]>=R[y]*.985&&hi-y<4)hi++;while(lo>0&&R[lo-1]>=R[y]*.985&&y-lo<4)lo--;const yc=(lo+hi)/2;
  // 구간마다 따라가기
  let sp=D,bs=-1;for(let q=.92;q<=1.081;q+=.01){let s=0;for(let i=0;i<n;i++){let m=0;for(let k=-3;k<=3;k++)m=Math.max(m,comb(yc+k,i,D*q));s+=m}if(s>bs){bs=s;sp=D*q}}
  const ys=new Float32Array(n).fill(NaN),q=new Float32Array(n);let si=0,sv=-1;
  const pk=(i,c,r)=>{let b=c,v=-1;for(let k=-r;k<=r;k+=.5){const t=comb(c+k,i,sp)-Math.abs(k)*.004;if(t>v){v=t;b=c+k}}return[b,v]};
  for(let i=2;i<n-2;i++){const [b,v]=pk(i,yc,4);if(v>sv){sv=v;si=i;ys[i]=b}}
  for(const d of [1,-1]){let c=ys[si];for(let i=si;i>=0&&i<n;i+=d){const [b,v]=pk(i,c,1.5);q[i]=v;if(v>.05)c=c*.4+b*.6;ys[i]=c}}
  const th=Math.max(.035,.4*q[si]*.7);
  let a=si,z=si,g=0;for(let i=si;i<n&&g<5;i++)if(q[i]>th){z=i;g=0}else g++;g=0;for(let i=si;i>=0&&g<5;i--)if(q[i]>th){a=i;g=0}else g++;
  if(z-a<4)continue;
  let x0=Math.max(0,a*ST-10),x1=Math.min(w-1,z*ST+ST+10);const lv=(x,k)=>{const y=Math.round(ys[Math.min(n-1,x/ST|0)]+k*sp);let m=0;for(let e=-1;e<2;e++)m=Math.max(m,o[(y+e)*w+x]||0);return m};
  const sm=[];for(let x=x0;x<x1;x+=3)for(let k=-2;k<=2;k++)sm.push(lv(x,k));sm.sort((p,q)=>p-q);const lt=Math.max(.05,Math.min(.3,sm[sm.length>>1]*.55)),ln=x=>{let c=0;for(let k=-2;k<=2;k++)if(lv(x,k)>lt)c++;return c};
  while(x0<x1&&!(ln(x0)>=4&&ln(x0+3)>=4&&ln(x0+6)>=4))x0++;while(x1>x0&&!(ln(x1)>=4&&ln(x1-3)>=4&&ln(x1-6)>=4))x1--;
  let c5=0,ct=0;for(let x=x0;x<x1;x+=2){ct++;if(ln(x)>=4)c5++}if(x1-x0<70||c5/ct<.8||out.some(t=>Math.abs(t.Y((x0+x1)/2)-ys[(x0+x1)/2/ST|0])<68&&x0<t.x1&&x1>t.x0))continue;
  const Y=x=>{const f=Math.max(0,Math.min(n-1.001,(x-ST/2)/ST)),i=f|0;return ys[i]*(1-f+i)+ys[Math.min(n-1,i+1)]*(f-i)};
  for(let k=-44;k<=44;k++)if(yc+k>=0&&yc+k<h)used[Math.round(yc+k)]=1;out.push({Y,sp,x0,x1,yc:Y((x0+x1)/2)})}
 return out.sort((a,b)=>a.yc-b.yc);
}
/* ---------- 기호 봉우리 ---------- */
function peaks(N,th){
 const out=[],{P,w,h}=N;
 for(let k=0;k<NC;k++){const p=P[k],t=th[k]||.35;for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){const i=y*w+x,v=p[i];if(v<t)continue;
  if(v<p[i-1]||v<p[i-w]||v<p[i-w-1]||v<p[i-w+1]||v<=p[i+1]||v<=p[i+w]||v<=p[i+w+1]||v<=p[i+w-1])continue;
  const q=(a,b,c)=>{const d=a+c-2*b;return d<-1e-4?Math.max(-.5,Math.min(.5,.5*(a-c)/d)):0};
  out.push({k,v,x:(x+q(p[i-1],v,p[i+1]))*2+.5,y:(y+q(p[i-w],v,p[i+w]))*2+.5})}}
 out.sort((a,b)=>b.v-a.v);const keep=[];
 const grp=k=>k<3?0:k<6?1:k<8?2:k<13?3:k<15?4:k==15?5:k==16?6:7,R=[[7,4],[6,6],[18,18],[8,10],[7,14],[5,5],[10,8],[8,10]];
 for(const s of out){const g=grp(s.k),[rx,ry]=R[g];if(!keep.some(t=>grp(t.k)==g&&Math.abs(t.x-s.x)<rx&&Math.abs(t.y-s.y)<ry))keep.push(s)}
 return keep;
}
const KS={g:{s:[4,1,5,2,-1,3,0],f:[0,3,-1,2,-2,1,-3]},f:{s:[2,-1,3,0,-3,1,-2],f:[-2,1,-3,0,-4,-1,-5]}};
const BASE=[0,2,4,5,7,9,11];
/* ---------- 한 장 읽기 ---------- */
async function page(gray,w0,h0,prog){
 const o0=ink(gray,w0,h0),sp0=spacing(o0,w0,h0);if(!sp0||sp0<4.2)return {err:sp0?'small':'none'};
 const im=resample(o0,w0,h0,D/sp0,skew(o0,w0,h0,sp0)),{o,w,h}=im;await tick();
 if(w*h>16e6)return {err:'big'};
 const S=staves(o,w,h);if(!S.length)return {err:'none'};
 const N=await infer(o,w,h,prog),{P}=N,ow=N.w,oh=N.h,b8=a=>{const r=new Uint8Array(a.length);for(let i=0;i<r.length;i++)r[i]=a[i]*255;return r},stem=b8(P[NC]),beam=b8(P[NC+1]),slur=b8(P[NC+2]),bar=b8(P[NC+3]),oi=b8(o);
 const at=(p,x,y)=>{const i=Math.round((x-.5)/2),j=Math.round((y-.5)/2);return i<0||j<0||i>=ow||j>=oh?0:p[j*ow+i]/255};
 const I=(x,y)=>{x=Math.round(x);y=Math.round(y);return x<0||y<0||x>=w||y>=h?0:oi[y*w+x]/255};
 const pk=peaks(N,{0:.4,1:.35,2:.35,15:.35,16:.35});
 S.forEach((s,i)=>{s.i=i;s.sym=[];s.pos=(x,y)=>(s.Y(x)-y)/(s.sp/2)});
 // 마디선
 for(const s of S){const xs=[];let run=null;for(let x=s.x0;x<=s.x1+4;x++){let c=0,t=0;const y=s.Y(x);for(let k=-2*s.sp+2;k<=2*s.sp-2;k+=2){t++;if(Math.max(at(bar,x,y+k),at(bar,x-1,y+k),at(bar,x+1,y+k))>.4)c++}
   if(c/t>.75){if(run)run[1]=x;else run=[x,x]}else if(run){xs.push((run[0]+run[1])/2);run=null}}
  if(run)xs.push((run[0]+run[1])/2);s.bars=[];for(const x of xs){const l=s.bars.length;if(l&&x-s.bars[l-1]<14)s.bars[l-1]=x;else if(x-s.x0>12)s.bars.push(x)}}
 // 같은 단으로 묶기
 const joined=(a,b)=>{const chk=x=>{let best=0;for(let d=-5;d<=5;d++){let c=0,t=0;const y0=a.Y(x)+2*a.sp+3,y1=b.Y(x)-2*b.sp-3;for(let y=y0;y<y1;y+=2){t++;if(Math.max(I(x+d,y),I(x+d-1,y),I(x+d+1,y))>.35)c++}best=Math.max(best,t?c/t:0)}return best>.93};
  if(b.yc-a.yc>320)return false;let n=0;const B=a.bars.filter(x=>b.bars.some(z=>Math.abs(z-x)<8));for(const x of B)if(chk(x))n++;return chk((a.x0+b.x0)/2)&&Math.abs(a.x0-b.x0)<12||B.length>0&&n>=B.length*.6};
 let sys=[];for(const s of S){const l=sys[sys.length-1];if(l&&joined(l[l.length-1],s))l.push(s);else sys.push([s])}
 // 보표에 나누기
 const led=(s,x,p)=>{let need=0,ok=0;for(let q=6;q<=Math.abs(p)+.3;q+=2){need++;const y=s.Y(x)-Math.sign(p)*q*s.sp/2;let c=0;for(const d of [-8,-7,7,8]){let m=0;for(let e=-1;e<=1;e++)m=Math.max(m,I(x+d,y+e));if(m>.12)c++}if(c>=2)ok++}return need?ok/need:1};
 for(const q of pk){let b=null,bv=1e9;for(const s of S){if(q.x<s.x0-6||q.x>s.x1+6)continue;const p=s.pos(q.x,q.y);let c=Math.max(0,Math.abs(p)-4),l=1;if(q.k<3&&c>1.6){l=led(s,q.x,p);c+=(1-l)*9}if(c<bv){bv=c;b=s;q.p=p;q.led=l}}if(q.k<3&&q.led<.3)continue;
  const lim=q.k<3?15:q.k<6?14:q.k==C.t3?18:q.k<8?4:q.k>=17?2:12;if(b&&Math.max(0,Math.abs(q.p)-4)<=lim){q.s=b;b.sym.push(q)}}
 for(const s of S)s.sym.sort((a,b)=>a.x-b.x);
 // 연결선이 안 보여도 높은음/낮은음 짝이면 묶기
 const cl=s=>{const c=s.sym.find(q=>q.k==C.g||q.k==C.f);return c&&c.x<s.x0+45?(c.k==C.g?'g':'f'):''};
 if(sys.length>1&&sys.every(a=>a.length==1)&&sys.length%2==0&&S.every((s,i)=>{const c=cl(s);return i%2?c!='g':c!='f'})&&S.some((s,i)=>i%2&&cl(s)=='f'))sys=sys.reduce((a,s,i)=>{if(i%2)a[a.length-1].push(s[0]);else a.push([s[0]]);return a},[]);
 return {S,sys,cl,at,I,stem,beam,slur,map:im.map,w,h,scale:sp0/D};
}
/* 기둥 따라가기 */
function trace(G,q){
 const {at,I,stem,beam}=G;let best=null;
 for(const dx of [6,5,7,4,8,-6,-5,-7,-4,-8]){const x=q.x+dx,on=y=>Math.max(at(stem,x,y),at(stem,x-1,y),at(stem,x+1,y))>.35||at(beam,x,y)>.45;
  const go=d=>{let y=q.y,g=0,l=q.y;while(g<4){y+=d*2;if(on(y)){l=y;g=0}else g++;if(Math.abs(y-q.y)>150)break}return l};
  const u=go(-1),b=go(1);let c=0,t=0;for(let y=u;y<=b;y+=2){t++;c+=Math.max(at(stem,x,y),at(stem,x-1,y),at(stem,x+1,y))}
  const len=b-u;if(len<16)continue;let sc=len*(c/t)-Math.abs(Math.abs(dx)-6)*.8;
  if(dx>0&&q.y-u<b-q.y&&b-q.y>14)sc*=.8;if(dx<0&&q.y-u>b-q.y&&q.y-u>14)sc*=.8;
  if(!best||sc>best.sc+.5)best={sc,x,u,b}}
 return best&&best.sc>12?best:null;
}
function events(G,s){
 const heads=s.sym.filter(q=>q.k<3),ev=[],{at,beam,I}=G,sp=s.sp;
 for(const q of heads){q.r=Math.round(q.p);q.st=q.k==2?null:trace(G,q)}
 const fr=heads.filter(q=>q.st).sort((a,b)=>a.st.x-b.st.x);
 for(const q of fr){let e=ev.find(e=>Math.abs(e.sx-q.st.x)<4&&q.st.u<=e.b+3&&q.st.b>=e.u-3&&e.h.every(h=>(h.k==1)==(q.k==1)||Math.abs(h.y-q.y)>1));
  if(e){e.h.push(q);e.u=Math.min(e.u,q.st.u);e.b=Math.max(e.b,q.st.b)}else ev.push({s,h:[q],sx:q.st.x,u:q.st.u,b:q.st.b})}
 for(const e of ev){const ys=e.h.map(h=>h.y),t=Math.min(...ys),b=Math.max(...ys);e.up=t-e.u>e.b-b;e.tip=e.up?e.u:e.b;
  let best=0;for(const dx of [-5,-4,4,5]){let y0=null,y1=null,g=0;for(let k=-6;k<sp*3.6;k++){const y=e.tip+(e.up?k:-k);if(e.up?y>t-3:y<b+3)break;if(at(beam,e.sx+dx,y)>.45){if(y0===null)y0=k;y1=k;g=0}else if(y0!==null&&++g>4)break}
    if(y0!==null&&y1-y0>=2){const bt=e.tip+(e.up?y0:-y0);e.bt=e.bt==null?bt:e.up?Math.min(e.bt,bt):Math.max(e.bt,bt);const n=Math.max(1,Math.min(4,Math.round((y1-y0+1-sp*.5)/(sp*.75))+1));best=Math.max(best,n);if(dx>0)e.R=1;else e.L=1}}
  e.nb=best;if(e.bt!=null)e.tip=e.bt;
  if(!best){let f=0;for(const q of s.sym)if((q.k==13||q.k==14)&&q.x-e.sx>-5&&q.x-e.sx<13&&Math.abs(q.y-e.tip)<sp*2.6&&(e.up?q.y>e.tip-6:q.y<e.tip+6)&&!q.used){f=q.k-12;q.used=1;break}e.nb=f}
  const k=e.h.some(h=>h.k==1)?1:0;e.d=k?2:1/2**e.nb;if(k)e.nb=0;e.x=e.h.reduce((a,h)=>a+h.x,0)/e.h.length;if(e.h.length>1){const xs=e.h.map(h=>h.x).sort((a,b)=>a-b);e.x=e.up?xs[0]:xs[xs.length-1]}}
 for(const q of heads.filter(q=>!q.st)){const k=q.k==2?4:q.k==1?2:1;let e=ev.find(e=>e.ns&&e.d==k&&Math.abs(e.x-q.x)<13);if(e)e.h.push(q);else ev.push({s,h:[q],x:q.x,d:k,nb:0,ns:1})}
 const RD={8:1,9:.5,10:.25,11:2,12:4};for(const q of s.sym)if(RD[q.k])ev.push({s,rest:1,h:[],x:q.x,y:q.y,p:q.p,d:RD[q.k],whole:q.k==12,nb:0});
 for(const q of s.sym)if(q.k==15){let b=null,bv=1e9;for(const e of ev){const L=e.rest?[{x:e.x,y:e.y}]:e.h;for(const h of L){const dx=q.x-h.x,dy=Math.abs(q.y-h.y+(e.rest?0:0));if(dx>6&&dx<(e.rest?18:27)&&dy<(e.rest?12:7.5)){const v=dx+dy;if(v<bv){bv=v;b=e}}}}if(b){if(!b.dd){b.d*=1.5;b.dd=[q]}else if(b.dd.length==1&&Math.abs(q.y-b.dd[0].y)<3&&q.x-b.dd[0].x>3.5){b.d*=1.75/1.5;b.dd.push(q)}}}
 ev.sort((a,b)=>a.x-b.x);
 // 꼬리로 묶인 무리
 let gid=0;const bs=ev.filter(e=>e.nb&&e.tip!=null&&(e.L||e.R));for(const e of bs)if(e.R){const n=bs.find(f=>f.x>e.x+4&&f.L&&f.up==e.up);if(n){let c=0,t=0;for(let i=1;i<8;i++){t++;const x=e.sx+(n.sx-e.sx)*i/8,y=e.tip+(n.tip-e.tip)*i/8;let m=0;for(let k=-6;k<=6;k+=2)m=Math.max(m,at(beam,x,y+k));if(m>.4)c++}if(c/t>.8){e.gid??=++gid;n.gid=e.gid}}}
 for(const q of s.sym)if(q.k==16){let b=null,bv=16;for(const g of new Set(bs.map(e=>e.gid).filter(Boolean))){const m=bs.filter(e=>e.gid==g),c=(m[0].sx+m[m.length-1].sx)/2,v=Math.abs(c-q.x)+Math.max(0,Math.min(...m.map(e=>Math.abs(e.tip-q.y)))-50);if(v<bv){bv=v;b=m}}
   if(!b){const N=ev.filter(e=>!e.whole);for(let i=0;i+1<N.length;i++)for(const n of [3,2]){const m=N.slice(i,i+n);if(m.length<n||m.some(e=>e.tr))continue;const t=m.reduce((a,e)=>a+e.d,0);if(![1.5,3,.75].includes(t)||n==2&&m.some(e=>e.gid))continue;const v=Math.abs((m[0].x+m[n-1].x)/2-q.x)+(n==2?4:0);if(v<bv){bv=v;b=m}}}
   if(b)for(const e of b)if(!e.tr){e.tr=1;e.d*=2/3}}
 return ev;
}
/* 마디 안에서 시작 시점 정하기 */
function timing(ev){
 ev=ev.filter(e=>!e.whole);const col=[];for(const e of ev){const c=col[col.length-1];if(c&&e.x-c.x<=11)c.e.push(e);else col.push({x:e.x,e:[e]})}
 let t=0;const done=[];
 col.forEach((c,i)=>{if(i){const cand=new Map();for(const e of c.e){const seen=new Set();for(const q of done)if(q.s==e.s&&q.t+q.d>t+.01){const z=Math.round((q.t+q.d)*96)/96;if(!seen.has(z)){seen.add(z);cand.set(z,(cand.get(z)||0)+(q.up===e.up||q.rest||e.rest?1.1:1))}}}
   if(!cand.size)for(const q of done)if(q.t+q.d>t+.01)cand.set(Math.round((q.t+q.d)*96)/96,1);
   let b=null,bv=-1;for(const [z,v] of [...cand].sort((a,b)=>a[0]-b[0]))if(v>bv+.3){bv=v;b=z}
   if(b===null)b=t+.25;t=b}
  for(const e of c.e){e.t=t;done.push(e)}});
 return done.reduce((m,e)=>Math.max(m,e.t+e.d),0);
}
/* 성부별 길이 합이 한 마디와 맞으면 그걸로 시점을 정한다 */
function solve(ev,L){
 for(const si of new Set(ev.map(e=>e.si))){const v=ev.filter(e=>e.si==si);if(v.length==1&&v[0].rest&&v[0].d>=2)v[0].whole=1}
 const E=ev.filter(e=>!e.whole),sum=v=>v.reduce((a,e)=>a+e.d,0),eq=v=>v.length&&Math.abs(sum(v)-L)<.03;for(const e of E)e.t=null;let un=0;
 const trip=v=>{if(eq(v))return 1;if(sum(v)<=L)return 0;const g=new Map();for(const e of v)if(e.gid&&!e.tr)(g.get(e.gid)||g.set(e.gid,[]).get(e.gid)).push(e);const C=[...g.values()].filter(c=>(c.length==3||c.length==6)&&c.every(e=>e.nb==c[0].nb)).slice(0,6);const o=v.map(e=>e.d);
  for(let s=1;s<1<<C.length;s++){v.forEach((e,i)=>e.d=o[i]);C.forEach((c,i)=>{if(s>>i&1)for(const e of c)e.d*=2/3});if(eq(v))return 1}v.forEach((e,i)=>e.d=o[i]);return 0};
 const lay=v=>{let t=0;for(const e of v){e.t=t;t+=e.d}};
 for(const si of new Set(E.map(e=>e.si))){const v=E.filter(e=>e.si==si).sort((a,b)=>a.x-b.x);const both=v.some((e,i)=>i&&e.x-v[i-1].x<11);
  if(!both&&trip(v)){lay(v);continue}
  const N=v.filter(e=>!e.rest),R=v.filter(e=>e.rest).slice(0,8),up=N.filter(e=>e.up!==false),dn=N.filter(e=>e.up===false);let best=null,bv=1e9;
  if(both||up.length&&dn.length)for(let s=0;s<1<<R.length;s++){const a=[...up],b=[...dn];let c=0;R.forEach((r,i)=>{if(s>>i&1){b.push(r);c+=Math.max(0,r.p+1)}else{a.push(r);c+=Math.max(0,1-r.p)}});const ok=eq(a)+eq(b);if(!ok)continue;c+=(2-ok)*50;if(c<bv){bv=c;best=[a,b]}}
  if(!best){const a=[...up],b=[...dn];for(const r of R)(r.p>=0?a:b).push(r);for(const q of [a,b]){q.sort((x,y)=>x.x-y.x);if(trip(q))best=[a,b]}}
  if(best)for(const q of best){q.sort((a,b)=>a.x-b.x);if(eq(q))lay(q);else if(q.length)un++}else un++}
 const K=E.filter(e=>e.t!=null).sort((a,b)=>a.x-b.x);if(!K.length)return null;
 // 순서가 뒤집히면 믿지 않는다
 let bad=0;for(let i=1;i<K.length;i++)if(K[i].x-K[i-1].x>12&&K[i].t<K[i-1].t-.01||K[i].x-K[i-1].x<4&&Math.abs(K[i].t-K[i-1].t)>.01)bad++;if(bad>K.length*.15)return null;
 for(const e of E)if(e.t==null){let b=null;for(const k of K)if(Math.abs(k.x-e.x)<=11&&(!b||Math.abs(k.x-e.x)<Math.abs(b.x-e.x)))b=k;if(b){e.t2=b.t;continue}const l=K.filter(k=>k.x<e.x).pop(),r=K.find(k=>k.x>e.x),t0=l?l.t:0,x0=l?l.x:K[0].x-20,t1=r?r.t:L,x1=r?r.x:Math.max(x0+20,e.x+20);e.t2=Math.round((t0+(t1-t0)*(e.x-x0)/(x1-x0))*4)/4}
 for(const e of E)if(e.t==null)e.t=Math.max(0,Math.min(L-.125,e.t2));
 return {un};
}
/* ---------- 여러 장 합치기 ---------- */
async function read(pages,prog){
 const G=[];for(let i=0;i<pages.length;i++){const p=pages[i];if(!p.omr){prog&&prog(i/pages.length,i);p.omr=await page(p.g,p.w,p.h,q=>prog&&prog((i+q)/pages.length,i));p.g=null}const r=p.omr;r.i=i;if(r.S)for(const s of r.S)for(const q of s.sym)q.key=q.used=q.ac=q.st=undefined;G.push(r)}
 const ok=G.filter(g=>g.S);if(!ok.length)throw Object.assign(Error('no'),{code:G[0]?.err||'none'});
 const M=[];let lastClef=[],keys=[],ts=null;const SY=ok.flatMap(g=>g.sys.map(s=>({g,s})));
 // 조표
 for(const y of SY){y.s.forEach((s,i)=>{let c=y.g.cl(s);if(!c)c=lastClef[i]||(y.s.length>1&&i==y.s.length-1?'f':'g');lastClef[i]=c;s.clef=c;
   const cx=(s.sym.find(q=>q.k==C.g||q.k==C.f)||{x:s.x0+14}).x,fh=(s.sym.find(q=>(q.k<3||q.k>=8&&q.k<=12)&&q.x>cx+14)||{x:1e9}).x;let n=0,sg=0,px=cx+12;
   for(const q of s.sym){if(q.k!=3&&q.k!=4||q.x<cx+5||q.x>fh)continue;if(q.x-px>(n?15:24))break;const g=q.k==3?1:-1;if(sg&&g!=sg||n>6)break;const e=KS[c][g>0?'s':'f'][n];if(Math.abs(q.p-e)>.85)break;q.key=1;sg=g;n++;px=q.x}
   s.key=n*sg;s.kx=px});
  const v=y.s.map(s=>s.key),cnt=new Map();v.forEach(k=>cnt.set(k,(cnt.get(k)||0)+1));y.key=[...cnt].sort((a,b)=>b[1]-a[1]||Math.abs(b[0])-Math.abs(a[0]))[0][0]}
 const kc=new Map();SY.forEach(y=>kc.set(y.key,(kc.get(y.key)||0)+1));
 SY.forEach((y,i)=>{const p=SY[i-1]?.key,n=SY[i+1]?.key;if(p!==undefined&&y.key!=p&&(n===undefined||n!=y.key)&&(kc.get(p)>1))y.key=p});
 for(const y of SY){const {g,s:ST}=y,top=ST[0];
  // 단 전체의 마디선: 보표마다 투표
  const all=ST.flatMap(s=>s.bars).sort((a,b)=>a-b),bars=[];for(const x of all){const l=bars[bars.length-1];if(l&&x-l.x<9){l.n++;l.x=(l.x*(l.n-1)+x)/l.n}else bars.push({x,n:1})}
  let B=bars.filter(b=>b.n>=ST.length*.6).map(b=>b.x);const xe=Math.max(...ST.map(s=>s.x1));if(!B.length||xe-B[B.length-1]>30)B.push(xe+5);
  const EV=ST.map(s=>events(g,s)),al={};for(let i=0;i<7;i++)al[i]=0;const k=y.key;for(let i=0;i<Math.abs(k);i++)al[k>0?[3,0,4,1,5,2,6][i]:[6,2,5,1,4,0,3][i]]=Math.sign(k);
  let x0=0;for(const x1 of B){const m={ev:[],y,x0:x0||Math.max(...ST.map(s=>s.kx))+6,x1};
   ST.forEach((s,i)=>{const L=s.sym.filter(q=>q.x>x0&&q.x<=x1),n=L.filter(q=>q.k>=17);
    if(!i&&n.length){const c=n.find(q=>q.k==C.c);if(c&&Math.abs(c.p)<1.6)m.ts=[4,4];else{const V={17:2,18:3,19:4,20:6,21:8,22:9,23:1};const a=n.filter(q=>q.p>.8),b=n.filter(q=>q.p<-.8);if(a.length&&b.length){a.sort((p,q)=>p.x-q.x);const nu=a.length>1&&V[a[0].k]==1?10+V[a[1].k]:V[a[0].k],de=V[b[0].k];if(nu>1&&[2,4,8].includes(de))m.ts=[nu,de]}}}
    const c2=L.filter(q=>(q.k==C.g||q.k==C.f)&&q.x>s.x0+60&&q.v>.5);
    const ac=L.filter(q=>q.k>=3&&q.k<=5&&!q.key);for(const e of EV[i])for(const h of e.h)if(h.x>x0&&h.x<=x1)h.ac=null;
    const hs=EV[i].flatMap(e=>e.h).filter(h=>h.x>x0&&h.x<=x1);
    for(const a of ac){let b=null,bv=1e9;for(const h of hs){const dx=h.x-a.x,dp=Math.abs(h.p-a.p);if(dx>7&&dx<42&&dp<1&&dx+dp*14<bv){bv=dx+dp*14;b=h}}if(b)b.ac={3:1,4:-1,5:0}[a.k]}
    const st={};for(const h of hs.sort((a,b)=>a.x-b.x)){let c=s.clef;for(const q of c2)if(q.x<h.x)c=q.k==C.g?'g':'f';const dia=(c=='g'?34:22)+h.r;if(h.ac!=null)st[dia]=h.ac;h.m=12*(Math.floor(dia/7)+1)+BASE[(dia%7+7)%7]+(st[dia]??al[(dia%7+7)%7]);h.dia=dia}
    for(const q of c2)s.clef=q.k==C.g?'g':'f';
    m.ev.push(...EV[i].filter(e=>e.x>x0&&e.x<=x1).map(e=>(e.si=i,e)))});
   m.ev.sort((a,b)=>a.x-b.x);if(m.ev.length||x1-x0>40)M.push(m);x0=x1}
 }
 // 박자표
 for(const m of M)m.len=timing(m.ev);
 let cur=M.map(m=>m.ts).find(Boolean),guess=false;if(!cur){const c=new Map();for(const m of M)if(m.len)c.set(m.len,(c.get(m.len)||0)+1);const l=[...c].filter(q=>[2,3,4,1.5].includes(q[0])).sort((a,b)=>b[1]-a[1])[0];cur=l?({2:[2,4],3:[3,4],1.5:[3,8]}[l[0]]||[4,4]):[4,4];guess=true}
 const first=cur,notes=[],ms=[];let T=0,bad=0;
 M.forEach((m,i)=>{if(m.ts)cur=m.ts;const L=cur[0]*4/cur[1];let l=m.len;const so=solve(m.ev,L);if(so)l=L;else l=timing(m.ev);
  if(l>L+.02){ // 숫자 없는 셋잇단
   const g=new Map();for(const e of m.ev)if(e.gid&&!e.tr){const k=e.si+':'+e.gid;(g.get(k)||g.set(k,[]).get(k)).push(e)}
   const sv=m.ev.map(e=>e.d),C=[...g.values()].filter(v=>(v.length==3||v.length==6)&&v.every(e=>e.nb==v[0].nb)).slice(0,6);let bl=l,bs=0;
   for(let s=1;s<1<<C.length;s++){m.ev.forEach((e,i)=>e.d=sv[i]);C.forEach((v,i)=>{if(s>>i&1)for(const e of v)e.d*=2/3});const q=timing(m.ev);if(Math.abs(q-L)<Math.abs(bl-L)-.03){bl=q;bs=s}if(Math.abs(q-L)<.03)break}
   m.ev.forEach((e,i)=>e.d=sv[i]);if(Math.abs(bl-L)<.05)C.forEach((v,i)=>{if(bs>>i&1)for(const e of v)e.d*=2/3});l=timing(m.ev)}
  let len=L,k=1;m.ok=(so?!so.un:Math.abs(l-L)<.05)||!m.ev.some(e=>!e.whole);
  if(!m.ok&&so)bad++;else if(!m.ok){if(i==0&&l<L){len=l;m.ok=true}else if(i==M.length-1&&l<L)m.ok=true;else{bad++;if(l>L)k=L/l}}
  const rec={t:T,len,ts:cur,page:m.y.g.i,ok:m.ok,box:m.y.s.map(s=>s)&&[m.x0,m.y.s[0].Y(m.x0)-2*D,m.x1,m.y.s[m.y.s.length-1].Y(m.x1)+2*D]};
  for(const e of m.ev)if(!e.rest)for(const h of e.h){const [px,py]=m.y.g.map(h.x+.5,h.y+.5);notes.push({t:T+(e.t||0)*k,d:e.d*k,p:h.m,s:e.si,ns:m.y.s.length,m:i,page:m.y.g.i,x:px,y:py,r:m.y.g.scale*5,_:h,g:m.y.g})}
  const g=m.y.g,a=g.map(rec.box[0],rec.box[1]),b=g.map(rec.box[2],rec.box[3]);rec.box=[...a,...b];ms.push(rec);T+=len});
 // 붙임줄
 const by=new Map();for(const n of notes){const k=n.s+':'+n.p;(by.get(k)||by.set(k,[]).get(k)).push(n)}
 const kill=new Set();for(const L of by.values()){L.sort((a,b)=>a.t-b.t);for(let i=L.length-1;i>0;i--){const a=L[i-1],b=L[i];if(Math.abs(a.t+a.d-b.t)>.03||a.g!=b.g||b._.x<=a._.x)continue;const {at,slur}=a.g,xa=a._.x+7,xb=b._.x-7;if(xb-xa<5||Math.abs(a._.y-b._.y)>12)continue;let c=0,t=0;for(let x=xa;x<=xb;x+=3){t++;let m=0;for(let k=-14;k<=14;k+=2)m=Math.max(m,at(slur,x,a._.y+k));if(m>.4)c++}
   if(c/t>.75){a.d+=b.d;kill.add(b)}}}
 const out=notes.filter(n=>!kill.has(n)).map(({_,g,...n})=>n).sort((a,b)=>a.t-b.t||a.p-b.p);
 return {notes:out,measures:ms,beats:T,ts:first,guess,key:SY[0].key,bad,errs:G.filter(g=>g.err).length};
}
return {load,read};
})();
if(typeof module!='undefined')module.exports=OMR;
