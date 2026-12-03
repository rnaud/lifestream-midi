import model from './expression-model.js';
import { expressionFeatures, inferNetwork, outputNames } from './expression-features.js';
export const expressionModelInfo={parameters:model.parameters,source:'Synthetic articulation examples',version:model.version};
export function predictExpression(note,context,role,engine,density,amount=1){
  const {y}=inferNetwork(model,expressionFeatures(note,context,role,engine,density));
  const strength=Math.max(0,Math.min(1,amount));
  return Object.fromEntries(outputNames.map((name,i)=>[name,.5+(y[i]-.5)*strength]));
}
