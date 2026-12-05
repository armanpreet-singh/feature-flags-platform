import assert from "node:assert/strict";
import test from "node:test";
import { act, createElement } from "react";
import { FeatureFlagsProvider, useFeatureFlag, useFeatureFlags } from "../dist/index.js";
class MiniNode {
 constructor(type,doc=null){this.nodeType=type;this.ownerDocument=doc;this.parentNode=null;this.childNodes=[];}
 appendChild(c){return this.insertBefore(c,null);}
 insertBefore(c,b){if(c.parentNode)c.parentNode.removeChild(c);const i=b===null?-1:this.childNodes.indexOf(b);if(i<0)this.childNodes.push(c);else this.childNodes.splice(i,0,c);c.parentNode=this;return c;}
 removeChild(c){const i=this.childNodes.indexOf(c);if(i<0)throw Error("not a child");this.childNodes.splice(i,1);c.parentNode=null;return c;}
 get firstChild(){return this.childNodes[0]??null;}
 get nextSibling(){if(!this.parentNode)return null;return this.parentNode.childNodes[this.parentNode.childNodes.indexOf(this)+1]??null;}
 get textContent(){return this.nodeType===3||this.nodeType===8?this.nodeValue??"":this.childNodes.map(x=>x.textContent).join("");}
 set textContent(v){for(const c of [...this.childNodes])this.removeChild(c);if(v!=="")this.appendChild(this.ownerDocument.createTextNode(String(v)));}
}
class MiniText extends MiniNode{constructor(v,d){super(3,d);this.nodeName="#text";this.nodeValue=String(v);}}
class MiniComment extends MiniNode{constructor(v,d){super(8,d);this.nodeName="#comment";this.nodeValue=String(v);}}
class MiniElement extends MiniNode{
 constructor(tag,d,ns="http://www.w3.org/1999/xhtml"){super(1,d);this.tagName=tag.toUpperCase();this.nodeName=this.tagName;this.localName=tag.toLowerCase();this.namespaceURI=ns;this.attributes=new Map();this.style={setProperty(){},removeProperty(){},getPropertyValue(){return "";}};}
 setAttribute(k,v){this.attributes.set(k,String(v));}setAttributeNS(_n,k,v){this.setAttribute(k,v);}
 getAttribute(k){return this.attributes.get(k)??null;}hasAttribute(k){return this.attributes.has(k);}
 removeAttribute(k){this.attributes.delete(k);}removeAttributeNS(_n,k){this.removeAttribute(k);}
 addEventListener(){}removeEventListener(){}focus(){this.ownerDocument.activeElement=this;}
}
class MiniIFrameElement extends MiniElement {}
class MiniDocument extends MiniNode{
 constructor(){super(9,null);this.ownerDocument=this;this.defaultView=null;this.documentElement=this.createElement("html");this.body=this.createElement("body");this.documentElement.appendChild(this.body);this.appendChild(this.documentElement);this.activeElement=this.body;}
 createElement(t){return new MiniElement(t,this);}createElementNS(ns,t){return new MiniElement(t,this,ns);}
 createTextNode(v){return new MiniText(v,this);}createComment(v){return new MiniComment(v,this);}
 addEventListener(){}removeEventListener(){}getElementById(){return null;}
}
const document=new MiniDocument();
const window={document,Node:MiniNode,Element:MiniElement,HTMLElement:MiniElement,HTMLIFrameElement:MiniIFrameElement,navigator:{userAgent:"mini-dom"},location:{protocol:"http:"},addEventListener(){},removeEventListener(){},getComputedStyle:()=>({getPropertyValue:()=>""}),requestAnimationFrame:cb=>setTimeout(cb,0),cancelAnimationFrame:id=>clearTimeout(id)};
document.defaultView=window;
Object.assign(globalThis,{document,window,Node:MiniNode,Element:MiniElement,HTMLElement:MiniElement,IS_REACT_ACT_ENVIRONMENT:true});
if(!globalThis.navigator)Object.defineProperty(globalThis,"navigator",{configurable:true,value:window.navigator});
const {createRoot}=await import("react-dom/client");
function deferred(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return{promise,resolve,reject};}
async function settle(){await new Promise(r=>setImmediate(r));}

test("mounted hooks evaluate, refresh one flag, retain last good values, and refresh all",async()=>{
 const calls=[],pending=new Map(),latest=new Map();let refreshAll;
 const evaluate=req=>{calls.push(req.flagKey);return pending.get(req.flagKey)?.shift()??Promise.resolve(true);};
 // biome-ignore lint/correctness/noComponentHookFactories: The test component closes over scenario-local state to assert hook updates.
 function Flag({flagKey}){const state=useFeatureFlag(flagKey,{attributes:{plan:"free"}},false);latest.set(flagKey,state);return createElement("output",{"data-loading":String(state.isLoading),"data-error":String(state.error!==null)},String(state.value));}
 // biome-ignore lint/correctness/noComponentHookFactories: The test component closes over scenario-local state to assert hook updates.
 function Tree(){refreshAll=useFeatureFlags().refresh;return createElement("section",null,createElement(Flag,{flagKey:"checkout"}),createElement(Flag,{flagKey:"analytics"}));}
 const container=document.createElement("div"),root=createRoot(container);
 await act(async()=>{root.render(createElement(FeatureFlagsProvider,{evaluate},createElement(Tree)));await settle();});
 assert.deepEqual(calls,["checkout","analytics"]);assert.equal(container.textContent,"truetrue");
 const retry=deferred();pending.set("checkout",[retry.promise]);
 await act(async()=>{latest.get("checkout").refresh();await settle();});
 assert.equal(calls.filter(x=>x==="checkout").length,2);assert.equal(calls.filter(x=>x==="analytics").length,1);
 assert.equal(container.textContent,"truetrue");assert.equal(container.firstChild.firstChild.getAttribute("data-loading"),"true");
 retry.resolve(false);await act(async()=>{await settle();});assert.equal(container.textContent,"falsetrue");
 const failed=deferred();pending.set("checkout",[failed.promise]);
 await act(async()=>{latest.get("checkout").refresh();await settle();});
 failed.reject(Error("temporary outage"));await act(async()=>{await settle();});
 assert.equal(container.textContent,"falsetrue");assert.equal(container.firstChild.firstChild.getAttribute("data-error"),"true");
 await act(async()=>{refreshAll();await settle();});
 assert.equal(calls.filter(x=>x==="checkout").length,4);assert.equal(calls.filter(x=>x==="analytics").length,2);
 await act(async()=>root.unmount());
});

test("mounted hook ignores late context results and closes subscriptions on unmount",async()=>{
 const old=deferred(),calls=[];let closed=0;
 const evaluate=req=>{calls.push(req.context.attributes?.plan);return req.context.attributes?.plan==="free"?old.promise:Promise.resolve(false);};
 const subscribeToRefresh=()=>({close(){closed++;}});
 // biome-ignore lint/correctness/noComponentHookFactories: The test component closes over scenario-local state to assert hook updates.
 function Probe({plan}){const state=useFeatureFlag("checkout",{attributes:{plan}},true);return createElement("output",null,String(state.value));}
 const container=document.createElement("div"),root=createRoot(container);
 const render=plan=>createElement(FeatureFlagsProvider,{evaluate,subscribeToRefresh},createElement(Probe,{plan}));
 await act(async()=>{root.render(render("free"));await settle();});assert.equal(container.textContent,"true");
 await act(async()=>{root.render(render("pro"));await settle();});assert.deepEqual(calls,["free","pro"]);
 old.resolve(true);await act(async()=>{await settle();});assert.equal(container.textContent,"false");
 await act(async()=>root.unmount());assert.equal(closed,1);
});
