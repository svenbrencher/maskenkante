const M = require(process.argv[2] || require("path").join(__dirname, "../Maskenkante/maskmath.js"));
const w=200,h=50;
// Kante: links weiß bis x<100, mit 1px AA und Zacken
function edgeMask(jag){ const a=new Float32Array(w*h); for(let y=0;y<h;y++){const e=100+(jag&&y%4<2?2:0); for(let x=0;x<w;x++) a[y*w+x]= x<e?1:0;} return a;}
function crossing(a,y){ for(let x=0;x<w-1;x++){ if(a[y*w+x]>=0.5&&a[y*w+x+1]<0.5){ return x+(a[y*w+x]-0.5)/(a[y*w+x]-a[y*w+x+1]); } } return NaN;}
const B=edgeMask(false);
const base=crossing(B,25);
const id=M.processMask(B,w,h,{smooth:0,shift:0,feather:0,contrast:0});
console.log("identity maxdiff", Math.max(...id.map((v,i)=>Math.abs(v-B[i]))));
for (const s of [-3,-0.5,0.4,2.5,10]) console.log("shift",s,"-> moved",(crossing(M.processMask(B,w,h,{smooth:0,shift:s,feather:0,contrast:0}),25)-base).toFixed(2));
for (const s of [1,3,10]) { const r=M.processMask(B,w,h,{smooth:s,shift:0,feather:0,contrast:0}); console.log("smooth",s,"moved",(crossing(r,25)-base).toFixed(2),"bg",r[25*w+5].toFixed(3),r[25*w+195].toFixed(3)); }
const J=edgeMask(true); const rj=M.processMask(J,w,h,{smooth:3,shift:0,feather:0,contrast:0});
console.log("jaggy rows before", crossing(J,24).toFixed(2),crossing(J,26).toFixed(2), "after", crossing(rj,24).toFixed(2), crossing(rj,26).toFixed(2));
// Übergang: Auswahl x in [60,140)
const S=new Float32Array(w*h); for(let y=0;y<h;y++)for(let x=60;x<140;x++)S[y*w+x]=1;
const W=M.transitionWeight(S,w,h,5); const row=[55,59,60,62,65,70,100].map(x=>W[25*w+x].toFixed(2)); console.log("weight",row.join(" "));
// Tempo
const N=2000; const big=new Float32Array(N*N); for(let i=0;i<big.length;i++) big[i]=((i%N)<1000)?1:0;
let t=Date.now(); const r=M.processMask(big,N,N,{smooth:5,shift:2,feather:2,contrast:30}); console.log("4MP full ms",Date.now()-t);
t=Date.now(); const d=M.downsample(big,N,N,2); const lr=M.processMask(d.data,d.w,d.h,{smooth:2.5,shift:1,feather:1,contrast:30}); M.upsample(lr,d.w,d.h,2,N,N); console.log("4MP draft(2x) ms",Date.now()-t);
t=Date.now(); M.transitionWeight(big,N,N,8); console.log("weight ms",Date.now()-t);
