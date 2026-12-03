// Real Chrome input, no test-only game hooks. Node 22+, CHROME_BIN if needed.
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {mkdtemp, mkdir, readFile, rm, writeFile} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {pathToFileURL} from "node:url";
const source = process.argv[2] || "index.html", screenshot = process.argv[3];
const url = /^(file|https?):/.test(source) ? source : pathToFileURL(path.resolve(source)).href;
const temp = await mkdtemp(path.join(os.tmpdir(),"loldodge-smoke-"));
const binary = process.env.CHROME_BIN || (process.platform === "darwin" ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : "google-chrome");
const proc = spawn(binary, ["--headless=new","--no-sandbox","--disable-dev-shm-usage","--disable-background-networking","--remote-debugging-port=0","--window-size=1440,940",`--user-data-dir=${temp}`,"about:blank"], {stdio:"ignore"});
const sleep = n=>new Promise(r=>setTimeout(r,n));
let ws, chromeError; proc.on("error",e=>{chromeError=e});
async function until(fn, timeout=5000) {
  let latest;
  for(const end=Date.now()+timeout;Date.now()<end;) {
    if (chromeError) throw chromeError;
    try {const result=await fn();if(result)return result}catch(e){latest=e}
    await sleep(40);
  }
  throw latest||new Error(`Timed out: ${fn}`);
}
try {
  const port=(await until(async()=>await readFile(path.join(temp,"DevToolsActivePort"),"utf8"))).split("\n")[0];
  const target=(await(await fetch(`http://localhost:${port}/json/list`)).json()).find(x=>x.type==="page");
  ws=new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((ok,no)=>{ws.onopen=ok;ws.onerror=no});
  let seq=0;const pending=new Map(),errors=[],webRequests=[];
  ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id){const [ok,no]=pending.get(m.id);pending.delete(m.id);m.error?no(Error(m.error.message)):ok(m.result)}
    if(m.method==="Runtime.exceptionThrown")errors.push(m.params.exceptionDetails.text);
    if(m.method==="Network.requestWillBeSent"&&/^https?:/.test(m.params.request.url))webRequests.push(m.params.request.url)};
  const cdp=(method,params={})=>new Promise((ok,no)=>{const id=++seq;pending.set(id,[ok,no]);ws.send(JSON.stringify({id,method,params}))});
  async function ev(expression){const r=await cdp("Runtime.evaluate",{expression,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value}
  const txt=id=>ev(`document.querySelector(${JSON.stringify(id)}).textContent.trim()`);
  const center=sel=>ev(`(()=>{const b=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return {x:b.x+b.width/2,y:b.y+b.height/2}})()`);
  const move=pt=>cdp("Input.dispatchMouseEvent",{type:"mouseMoved",...pt});
  async function click(sel){const p=await center(sel);await move(p);for(const type of ["mousePressed","mouseReleased"])await cdp("Input.dispatchMouseEvent",{type,...p,button:"left",clickCount:1})}
  async function key(k){for(const type of ["keyDown","keyUp"])await cdp("Input.dispatchKeyEvent",{type,key:k.toLowerCase(),code:"Key"+k,windowsVirtualKeyCode:k.charCodeAt(0)})}
  const keys=()=>ev(`Array.from(document.querySelectorAll('.target'),e=>e.dataset.key).sort().join('')`);
  await Promise.all(["Runtime.enable","Page.enable","Network.enable"].map(m=>cdp(m)));
  await cdp("Emulation.setDeviceMetricsOverride",{width:1440,height:940,deviceScaleFactor:1,mobile:false});
  await cdp("Page.navigate",{url});await until(async()=>(await keys())==="EQRW");
  await click("#library");await until(()=>ev(`document.querySelector('#skills').open`));await click(".skill-option");await until(()=>ev(`!document.querySelector('#skills').open`));
  await ev(`const dur=document.querySelector('#duration');dur.value='30';dur.dispatchEvent(new Event('change'))`);
  await click("#action");
  const targetQ='.target[data-key="Q"]', before=await center(targetQ);
  await sleep(150);assert.notDeepEqual(await center(targetQ),before,"Q moves");
  for(const k of "QWER"){await move(await center(`.target[data-key="${k}"]`));await key(k)}
  assert.equal(await txt("#hits"),"4","all four aimed strikes counted");
  await move(await center("#library"));await key("Q");assert.equal(await txt("#hits"),"4","off-target key cannot score");assert.notEqual(await txt("#accuracy"),"100%");
  await click("#action");let time=await txt("#time");await sleep(1150);assert.equal(await txt("#time"),time,"paused time remains fixed");await click("#action");
  const cue=()=>ev(`document.querySelector('.pads .cued')?.id||''`);
  const a=await until(cue,9000);assert.equal(await ev(`document.querySelectorAll('.pads .cued').length`),1);
  if(screenshot){const png=await cdp("Page.captureScreenshot",{format:"png"});await mkdir(path.dirname(path.resolve(screenshot)),{recursive:true});await writeFile(screenshot,Buffer.from(png.data,"base64"))}
  await click("#"+a);assert.equal(await cue(),"","click clears cue");
  const b=await until(cue,9000);await key(b.slice(-1));assert.equal(await cue(),"","key clears cue");
  assert.equal(await txt("#hits"),"6","both pad response methods score");
  await until(async()=>/replay|again/i.test(await txt("#action")),36000);
  assert.match(await txt("#overlay"),/6/,"results include hits");await click("#action");assert.equal(await txt("#hits"),"0");assert.equal(await keys(),"EQRW");
  assert.equal(errors.length,0,errors.join("\n"));if(url.startsWith("file:"))assert.equal(webRequests.length,0,"offline session requires no web requests");
  console.log("Passed: library, four aimed strikes, miss, pause/resume, single cue, pad click/key, timed results, replay, no runtime exceptions."+ (url.startsWith("file:")?" No HTTP requests.":""));
} finally {
  ws?.close();proc.kill("SIGTERM");await Promise.race([new Promise(r=>proc.once("exit",r)),sleep(1500)]);
  await rm(temp,{recursive:true,force:true,maxRetries:3,retryDelay:120});
}
