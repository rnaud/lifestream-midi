import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import model from '../src/expression-model.js';
import { predictExpression } from '../src/expression.js';
import { expressionFeatures, inferNetwork } from '../src/expression-features.js';

test('shipped expression weights are trained, finite, and match the validation report', async()=>{
  const report=JSON.parse(await readFile(new URL('../models/expression-report.json',import.meta.url)));
  assert.equal(model.weights.length,872);assert.equal(model.parameters,report.parameters);
  assert.ok(model.weights.every(Number.isFinite));
  assert.ok(report.validationMSE<report.constantBaselineMSE*.2);
  assert.equal(report.trainingExamples,4096);assert.equal(report.validationExamples,768);
});
test('learned articulation responds to velocity and connected sustained phrases',()=>{
  const note={pitch:67,velocity:.2,duration:1.5};
  const disconnected={prevGap:1,nextGap:1,interval:2,phase:.5},connected={...disconnected,prevGap:0};
  const soft=predictExpression(note,disconnected,'melody','air',2);
  const loud=predictExpression({...note,velocity:.9},disconnected,'melody','air',2);
  const legato=predictExpression(note,connected,'melody','air',2);
  assert.ok(loud.brightness>soft.brightness+.2);assert.ok(loud.excitation>soft.excitation+.2);
  assert.ok(legato.attack<soft.attack);assert.ok(legato.legato>soft.legato+.2);
  assert.deepEqual(predictExpression(note,connected,'melody','air',2,0),Object.fromEntries(Object.keys(soft).map(k=>[k,.5])));
});
test('inference stays bounded on extreme MIDI notes and timings',()=>{
  for(const pitch of [0,24,60,127])for(const duration of [.001,.1,20,1200]){
    const x=expressionFeatures({pitch,duration,velocity:1},{prevGap:-20,nextGap:100,interval:127,phase:1},'bass','bass',10000);
    const {y}=inferNetwork(model,x);assert.equal(x.length,18);assert.ok(x.every(n=>n>=0&&n<=1));assert.ok([...y].every(n=>Number.isFinite(n)&&n>=0&&n<=1));
  }
});
