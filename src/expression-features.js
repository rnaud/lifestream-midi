import { roles } from './arrangement.js';
const clamp = n => Math.max(0,Math.min(1,n));
export const outputNames=['brightness','excitation','attack','release','vibrato','swell','decay','legato'];
export const featureNames=['pitch','velocity','duration','previousGap','nextGap','interval','density','phrasePosition',...roles,'pitchedStrike','string','sustained','noise'];
export function expressionFeatures(note,context,role,engine,density) {
  const family=engine==='string'?1:['modal','fm','bass'].includes(engine)?0:engine==='drums'?3:2;
  return [clamp((note.pitch-24)/84),clamp(note.velocity),clamp(Math.log1p(note.duration)/Math.log(9)),
    clamp((context.prevGap+.2)/2.2),clamp((context.nextGap+.2)/2.2),clamp((context.interval+12)/24),clamp(density/20),clamp(context.phase),
    ...roles.map(r=>r===role?1:0),...[0,1,2,3].map(i=>i===family?1:0)];
}
export function inferNetwork(model,x) {
  const {input,hidden,output,weights:w}=model;
  const h=new Float64Array(hidden), y=new Float64Array(output);
  const b1=input*hidden, w2=b1+hidden, b2=w2+hidden*output;
  for(let j=0;j<hidden;j++){let sum=w[b1+j];for(let i=0;i<input;i++)sum+=x[i]*w[j*input+i];h[j]=Math.tanh(sum);}
  for(let k=0;k<output;k++){let sum=w[b2+k];for(let j=0;j<hidden;j++)sum+=h[j]*w[w2+k*hidden+j];y[k]=1/(1+Math.exp(-sum));}
  return {h,y};
}
