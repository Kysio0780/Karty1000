import { chromium } from "@playwright/test";
const APP_URL = "https://kysio0780.github.io/Karty1000/";
const INIT = `
window.__send = []; window.__recv = [];
const _send = RTCDataChannel.prototype.send;
RTCDataChannel.prototype.send = function (d) { window.__send.push(String(d).slice(0,50)); return _send.call(this,d); };
window.__patched = RTCDataChannel.prototype.send !== _send;
const Orig = window.RTCPeerConnection; window.RTCPeerConnection = function (...a){const pc=new Orig(...a); (window.__pcs=window.__pcs||[]).push(pc); return pc;}; window.RTCPeerConnection.prototype = Orig.prototype;
`;
async function startOffline(p:any){ if(!(await p.locator("#player-name").isVisible().catch(()=>false))){ await p.locator('button[title="Nowa gra"]').first().click(); await p.waitForTimeout(400);} await p.fill("#player-name","TestQA"); await p.locator('form button[type="submit"]').first().click(); await p.waitForTimeout(800);}
async function tryClick(p:any,t:string,timeout=8000){try{await p.locator(`button[title="${t}"], button:has-text("${t}")`).first().click({timeout});return true;}catch{return false;}}
async function main(){
  const b=await chromium.launch({headless:true}); const ctx=await b.newContext(); await ctx.addInitScript(INIT);
  const host=await ctx.newPage(); const client=await ctx.newPage();
  await host.goto(APP_URL,{waitUntil:"domcontentloaded"}); await host.waitForTimeout(1200); await startOffline(host);
  await tryClick(host,"Gra przez WiFi"); await host.fill("#mp-host-name","Gospodarz"); await tryClick(host,"Utwórz salonik");
  await host.waitForFunction(()=>(document.querySelector('textarea[aria-label="Kod salonika do skopiowania"]') as any)?.value?.length>0,undefined,{timeout:20000});
  const offer=await (host.locator('textarea[aria-label="Kod salonika do skopiowania"]') as any).inputValue();
  await client.goto(APP_URL,{waitUntil:"domcontentloaded"}); await client.waitForTimeout(1200); await startOffline(client);
  await tryClick(client,"Gra przez WiFi"); await tryClick(client,"Chcę dołączyć do salonika");
  await client.fill("#mp-join-name","Gosc"); await client.fill("#mp-join-code",offer); await tryClick(client,"Dołącz do salonika");
  const a=client.locator('textarea[aria-label="Kod odpowiedzi do skopiowania"]'); await a.waitFor({state:"visible",timeout:30000});
  await client.waitForFunction(()=>(document.querySelector('textarea[aria-label="Kod odpowiedzi do skopiowania"]') as any)?.value?.length>0,undefined,{timeout:20000});
  const answer=await a.inputValue();
  const ai=host.locator('textarea[placeholder="WKLEJ KOD ODPOWIEDZI TUTAJ"]'); await ai.waitFor({state:"visible",timeout:10000});
  await ai.fill(answer); await tryClick(host,"Przetwórz odpowiedź");
  await host.waitForTimeout(10000);
  console.log(JSON.stringify({
    patched: await host.evaluate(()=>(window as any).__patched),
    hostPcs: await host.evaluate(()=>(window as any).__pcs.map((p:any)=>p.connectionState).join("+")),
    clientPcs: await client.evaluate(()=>(window as any).__pcs.map((p:any)=>p.connectionState).join("+")),
    hostSend: await host.evaluate(()=>(window as any).__send),
    clientRecvHint: await client.evaluate(()=>document.body.innerText.includes("LICYTACJ")||document.body.innerText.includes("licytacj")),
  },null,2));
  await b.close();
}
main().catch(e=>{console.error("FATAL",String(e).slice(0,300));process.exit(1);});
