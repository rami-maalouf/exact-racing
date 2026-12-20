// coordinates are metres east and south of the start line.
const knots = [
  [0,0], [0,-140], [3,-204], [24,-251], [82,-280], [171,-275],
  [242,-248], [265,-195], [252,-146], [183,-91], [160,-45],
  [183,6], [242,21], [301,-21], [335,-120], [367,-171],
  [430,-192], [492,-161], [522,-62], [514,53], [464,136],
  [374,175], [320,233], [309,303], [269,352], [208,349],
  [170,312], [156,234], [112,187], [57,180], [15,159], [0,115],
];

function sample(i, t) {
  const p = j => knots[(i + j + knots.length) % knots.length];
  return [0,1].map(k => {
    const [a,b,c,d] = [-1,0,1,2].map(j=>p(j)[k]);
    return b + .5*t*(c-a + t*(2*a-5*b+4*c-d + t*(3*(b-c)+d-a)));
  });
}
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

function makeTrack() {
  const arc = [{x:0,z:0,s:0}];
  let length = 0;
  for (let i=0;i<knots.length;i++) {
    for (let j=1;j<=80;j++) {
      const [x,z]=sample(i,j/80), prev=arc.at(-1);
      length+=Math.hypot(x-prev.x,z-prev.z);
      arc.push({x,z,s:length});
    }
  }
  const n=Math.ceil(length/2), step=length/n;
  let j=1;
  const points=Array.from({length:n},(_,i)=>{
    const s=i*step;
    while(arc[j].s<s) j++;
    const a=arc[j-1],b=arc[j],t=(s-a.s)/(b.s-a.s);
    return {x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t};
  });
  const p=i=>points[(i+n)%n];
  points.forEach((v,i)=>v.h=Math.atan2(p(i+2).x-p(i-2).x,p(i-2).z-p(i+2).z));
  points.forEach((v,i)=>v.bend=wrap(p(i+2).h-p(i-2).h)/(4*step));
  function at(s){
    const index=((s%length+length)%length)/step,i=Math.floor(index),t=index-i;
    const a=p(i),b=p(i+1);
    return {x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t,h:a.h+wrap(b.h-a.h)*t,bend:a.bend+(b.bend-a.bend)*t};
  }
  return {points,at,step,length};
}

export const track=makeTrack();
