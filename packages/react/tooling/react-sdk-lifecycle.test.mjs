import assert from "node:assert/strict";
import test from "node:test";
import { createFeatureFlagRequestKey, startFeatureFlagEvaluation, startFeatureFlagRefreshSubscription } from "../dist/evaluation.js";
async function settle(){await new Promise((resolve)=>setImmediate(resolve));}
function deferred(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return{promise,resolve,reject};}

test("request generations distinguish provider-wide and per-flag refreshes",()=>{
 const initial=createFeatureFlagRequestKey("checkout",'{"plan":"free"}',false,0,0);
 assert.notEqual(createFeatureFlagRequestKey("checkout",'{"plan":"free"}',false,1,0),initial);
 assert.notEqual(createFeatureFlagRequestKey("checkout",'{"plan":"free"}',false,0,1),initial);
});
test("evaluation runs asynchronously and commits Boolean results",async()=>{
 const events=[];const stop=startFeatureFlagEvaluation(async(req)=>{events.push(req.flagKey);return true;},{flagKey:"checkout"},v=>events.push(v),e=>events.push(e));
 assert.deepEqual(events,[]);await settle();assert.deepEqual(events,["checkout",true]);stop();
});
test("obsolete and unmounted requests cannot commit",async()=>{
 const a=deferred(),b=deferred(),commits=[];
 const stopA=startFeatureFlagEvaluation(()=>a.promise,{},v=>commits.push(v),e=>commits.push(e));await settle();stopA();
 const stopB=startFeatureFlagEvaluation(()=>b.promise,{},v=>commits.push(v),e=>commits.push(e));await settle();
 a.resolve(true);b.resolve(false);await settle();assert.deepEqual(commits,[false]);stopB();
 const p=deferred(),discarded=[];const stop=startFeatureFlagEvaluation(()=>p.promise,{},v=>discarded.push(v),e=>discarded.push(e));await settle();stop();p.resolve(true);await settle();assert.deepEqual(discarded,[]);
});
test("rejections and invalid Boolean results enter the error path",async()=>{
 const errors=[];const stop=startFeatureFlagEvaluation(async()=>{throw new Error("offline");},{},v=>errors.push(v),e=>errors.push(e));await settle();stop();assert.match(errors[0].message,/offline/u);
 const invalid=[];const stopInvalid=startFeatureFlagEvaluation(async()=>"true",{},v=>invalid.push(v),e=>invalid.push(e));await settle();stopInvalid();assert.ok(invalid[0] instanceof TypeError);
});
test("throwing consumer callbacks cannot create unhandled evaluation rejections",async()=>{
 let reported;const stop=startFeatureFlagEvaluation(async()=>true,{},()=>{throw new Error("state callback failed");},e=>{reported=e;throw new Error("error callback failed");});await settle();stop();assert.match(reported.message,/state callback failed/u);
});
test("refresh notifications coalesce within one microtask",async()=>{
 let notify,refreshes=0,closed=0;const errors=[];
 const stop=startFeatureFlagRefreshSubscription(fn=>{notify=fn;return{close(){closed++;}};},()=>{refreshes++;},e=>errors.push(e));
 notify();notify();notify();assert.equal(refreshes,0);await settle();assert.equal(refreshes,1);stop();assert.equal(closed,1);assert.deepEqual(errors,[]);
});
test("subscription cleanup failures are normalized and isolated",()=>{
 const errors=[];const stop=startFeatureFlagRefreshSubscription(()=>({close(){throw new Error("close failed");}}),()=>undefined,e=>errors.push(e));
 assert.doesNotThrow(stop);assert.match(errors[0].message,/close failed/u);
});
test("refresh subscription setup failures are normalized and isolated",()=>{
 const errors=[];const stop=startFeatureFlagRefreshSubscription(()=>{throw "offline";},()=>undefined,e=>errors.push(e));
 assert.ok(errors[0] instanceof Error);assert.match(errors[0].message,/refresh subscription failed/u);assert.doesNotThrow(stop);
});
