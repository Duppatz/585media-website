import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const html = await readFile(new URL("../public/oda-stay-official.html", import.meta.url), "utf8");
const js = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(m=>m[1]);
const authScript = js.find(x=>x.includes("function openRegistration(checkOnly)"));
assert.ok(authScript);
function originBinding(origin) {
  const prelude=authScript.slice(authScript.indexOf('const auth = $("auth")'),authScript.indexOf('$("authLogo").src'));
  const context=vm.createContext({$:()=>({}),location:{origin}});
  return vm.runInContext(prelude+"\napiOrigin",context);
}
function authHarness() {
  const listeners={}, messages=[], calls=[];
  const frame={dataset:{}, contentWindow:{postMessage(data,target){messages.push({data,target});}},
    addEventListener(type,fn){listeners[type]=fn;}};
  const host={firstElementChild:null,replaceChildren(x){this.firstElementChild=x;},hidden:true};
  const controls={authBody:{},resetChannel:{replaceChildren(){}},authHelp:{}};
  const window={top:{location:{href:""}},addEventListener(type,fn){listeners[type]=fn;}};
  const context=vm.createContext({
    window,host,auth:{open:true},apiOrigin:"http://localhost:3000",phoneInput:{value:"700000001"},
    mode:"signup",phase:"start",timer:undefined,helloTimer:undefined,channels:[],
    document:{createElement(){return frame;}},$:(id)=>controls[id],Option:function(){},
    busy(){},say(value){calls.push(value);},show(next){calls.push(next);},unload(){},
    clearTimeout(){},clearInterval(){},setTimeout(){return 1;},setInterval(){return 2;},
    clearProof(){},AbortSignal,fetch:async()=>({ok:true,json:async()=>({success:true,businesses:[{id:"qa"}]})})
  });
  const piece=authScript.slice(authScript.indexOf("function openRegistration"),authScript.indexOf('document.querySelectorAll("[data-auth]")'));
  vm.runInContext(piece,context);
  return {context,host,frame,listeners,messages,calls,window};
}
test("website keeps all scripts syntactically valid and only approved origins can connect",()=>{
  js.forEach(script=>assert.doesNotThrow(()=>new vm.Script(script)));
  assert.equal(originBinding("https://585media.co.tz"),"https://api.585media.co.tz");
  assert.equal(originBinding("https://www.585media.co.tz"),"https://api.585media.co.tz");
  assert.equal(originBinding("http://localhost:3000"),"http://localhost:3000");
  assert.equal(originBinding("https://oda-business-center-qa.onrender.com"),"https://oda-business-center-qa.onrender.com");
  for(const origin of ["null","https://example.org","https://585media.co.tz.evil.test","https://oda-stay-585media-staging-qa.onrender.com"])
    assert.equal(originBinding(origin),null);
});
test("signup modal starts only after trusted backend frame is ready; duplicate READY does not send OTP twice",async()=>{
  const h=authHarness();
  vm.runInContext("openRegistration(false)",h.context);
  h.listeners.load();
  assert.equal(h.messages[0].data.type,"ODA_INLINE_HELLO");
  const data={type:"ODA_INLINE_READY",channels:["whatsapp"],signupWhatsapp:true};
  await h.listeners.message({origin:"https://api.585media.co.tz",source:h.frame.contentWindow,data});
  await h.listeners.message({origin:"http://localhost:3000",source:{},data});
  assert.equal(h.messages.length,1);
  await h.listeners.message({origin:"http://localhost:3000",source:h.frame.contentWindow,data});
  await h.listeners.message({origin:"http://localhost:3000",source:h.frame.contentWindow,data});
  assert.equal(h.messages.length,2);
  assert.equal(h.messages[1].data.type,"ODA_INLINE_PHONE");
  assert.equal(h.messages[1].data.phone,"700000001");
  assert.equal(h.host.hidden,false);
  await h.listeners.message({origin:"http://localhost:3000",source:h.frame.contentWindow,data:{type:"ODA_INLINE_DETAILS"}});
  assert.equal(h.host.className,"");
});
test("opening Business Center requires actual successful session lookup and nonempty memberships",async()=>{
  const h=authHarness();
  h.context.fetch=async()=>({ok:false,json:async()=>({success:false,code:"LOGIN_REQUIRED"})});
  await assert.rejects(vm.runInContext("workspace()",h.context),/session could not be confirmed/i);
  assert.equal(h.window.top.location.href,"");
  h.context.fetch=async()=>({ok:true,json:async()=>({success:true,businesses:[]})});
  await assert.rejects(vm.runInContext("workspace()",h.context),/session could not be confirmed/i);
  h.context.fetch=async(url,opts)=>{
    assert.equal(url,"http://localhost:3000/api/dashboard/me");
    assert.equal(opts.credentials,"include");
    return {ok:true,json:async()=>({success:true,businesses:[{id:"qa"}]})};
  };
  await vm.runInContext("workspace()",h.context);
  assert.equal(h.window.top.location.href,"http://localhost:3000/oda-stay");
});
