import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {fetchRemoteManifest,downloadRemotePayload,validateRemoteManifest,remoteManifestURL,remoteOriginPermission,
  remoteUpdateDecision,remoteState,nextRemoteCheck,checkRemoteCandidate,runRemoteChecks,dueRemotePacks,installRemoteScheduler,REMOTE_ALARM} from "../pack-remote.mjs";
import {remoteStamp,REMOTE_CHANGE} from "../reference-packs.mjs";
import {validateReferencePack,packMetadata} from "../pack-schema.mjs";
import {mountPackManager} from "../pack-manager.mjs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url));
const source=JSON.parse(read("data/fish.json")),core={release:source.release,dataset:String(source.dataset)};
const base="examples/remote-pack-demo/",manifestURL="https://data.basinmap.org/packs/demo/local-reference-demo-manifest.json";
const fixture=n=>{
  const m=JSON.parse(read(base+"release-"+n+"/local-reference-demo-manifest.json"));
  return {manifest:m,bytes:read(base+"release-"+n+"/"+new URL(m.download_url).pathname.split("/").at(-1))};
};
const one=fixture(1),two=fixture(2),pack1=validateReferencePack(JSON.parse(one.bytes),source),pack2=validateReferencePack(JSON.parse(two.bytes),source);
const clock=2000000000000;
function server(fixture,{error=false,corrupt=false,manifest=null}={}){
  const calls=[];
  return {calls,fetch:async(url,options)=>{
    calls.push({url,options});
    if(error)throw Error("offline");
    if(url===manifestURL)return new Response(JSON.stringify(manifest??fixture.manifest),{headers:{"Content-Type":"application/json"}});
    if(url===fixture.manifest.download_url){const bytes=Buffer.from(fixture.bytes);if(corrupt)bytes[40]^=1;return new Response(bytes,{headers:{"Content-Type":"application/json"}});}
    throw Error("Unexpected URL "+url);
  }};
}
// Deterministic store mirror for network/scheduling tests; browser harness tests
// the production IndexedDB transaction separately.
function mockStore(start){
  let metadata=start?structuredClone(start):undefined;
  let payload=start?pack1:null,backup=null;
  const assertStamp=expected=>{if(remoteStamp(metadata)!==expected)throw Error("Stale pack revision");};
  return {available:true,list:async()=>metadata?[structuredClone(metadata)]:[],getMetadata:async()=>metadata?structuredClone(metadata):undefined,
    installRemote:async(pack,remote,expected,options={})=>{
      assertStamp(expected);if(options.requireActive&&(!metadata?.enabled||!metadata?.remote?.auto))throw Error("inactive");
      backup=metadata?{metadata,payload}:null;payload=pack;
      metadata={...packMetadata(pack,metadata?.enabled===true),installed_at:"new",has_backup:Boolean(backup),lookup_options:metadata?.lookup_options,
        remote:{...remote,revision:"r"+remote.manifest.sequence}};
      return metadata;
    },
    setRemoteStatus:async(id,expected,status,opts={})=>{assertStamp(expected);if(opts.requireActive&&(!metadata.enabled||!metadata.remote.auto))throw Error("inactive");metadata.remote={...metadata.remote,...status};},
    setRemoteAuto:async(id,expected,auto,next)=>{assertStamp(expected);metadata.remote={...metadata.remote,auto,next_check_at:next,revision:"paused"+auto};},
    disconnectRemote:async(id,expected)=>{assertStamp(expected);delete metadata.remote;},
    rollbackRemote:async(id,expected)=>{assertStamp(expected);if(!backup)throw Error("No backup");metadata={...backup.metadata,remote:{...backup.metadata.remote,auto:false},has_backup:false};payload=backup.payload;backup=null;},
    setEnabled:async(id,enabled)=>{metadata.enabled=enabled;if(metadata.remote)metadata.remote.revision="state"+enabled;},
    setLookupOptions:async(id,opts)=>{metadata.lookup_options=opts;},
    state:()=>({metadata,payload,backup})};
}
const installed=({enabled=true,auto=true,due=true}={})=>({...packMetadata(pack1,enabled),installed_at:"old",
  remote:{...remoteState(manifestURL,one.manifest,auto,{now:clock,random:()=>.5}),next_check_at:due?clock-1:clock+100,revision:"r1"}});
test("manifest validates compatible release, immutable same-directory HTTPS URLs, fields, sizes and publisher",()=>{
  assert.deepEqual(validateRemoteManifest(one.manifest,manifestURL,core),one.manifest);
  assert.equal(remoteOriginPermission(manifestURL),"https://data.basinmap.org/*");
  for(const url of ["http://data.basinmap.org/x.json","https://localhost/x.json","https://127.0.0.1/x.json","https://data.basinmap.org/a.json?token=x","https://user@data.basinmap.org/a.json","https://data.basinmap.org/../a.json","https://data.basinmap.org/%2f.json","https://data.basinmap.org/a.js"])assert.throws(()=>remoteManifestURL(url));
  for(const mutate of [m=>m.javascript="x",m=>m.byte_count=8e6,m=>m.sha256="abc",m=>m.sequence=0,m=>m.pack.col_release="unknown",m=>m.publisher.url="file:///tmp/x",m=>m.download_url="https://other.org/pack.json",m=>m.download_url="https://data.basinmap.org/elsewhere/pack.json",m=>m.download_url=manifestURL]){
    const m=structuredClone(one.manifest);mutate(m);assert.throws(()=>validateRemoteManifest(m,manifestURL,core));
  }
});
test("static download validates raw bytes with SHA-256 and schema, no redirect, credentials or referrer",async()=>{
  const srv=server(one),manifest=await fetchRemoteManifest(manifestURL,core,{request:srv.fetch});
  const pack=await downloadRemotePayload(manifest,source,{request:srv.fetch});
  assert.deepEqual(pack,pack1);assert.equal(srv.calls.length,2);
  for(const {options} of srv.calls){assert.equal(options.redirect,"error");assert.equal(options.credentials,"omit");assert.equal(options.referrerPolicy,"no-referrer");assert.equal(options.method,"GET");}
  await assert.rejects(downloadRemotePayload(manifest,source,{request:server(one,{corrupt:true}).fetch}),/checksum/);
  const wrong=structuredClone(manifest);wrong.pack.title="Unverified different title";
  await assert.rejects(downloadRemotePayload(wrong,source,{request:srv.fetch}),/metadata/);
  await assert.rejects(fetchRemoteManifest(manifestURL,core,{request:async()=>new Response("x".repeat(17*1024))}),/size limit|not JSON/);
  await assert.rejects(fetchRemoteManifest(manifestURL,core,{request:async()=>{const r=new Response(JSON.stringify(manifest));Object.defineProperty(r,"redirected",{value:true});return r;}}),/unavailable/);
  const bytes=new TextEncoder().encode(JSON.stringify({...JSON.parse(one.bytes),executable:"x"})),invalid={...manifest,byte_count:bytes.length,sha256:createHash("sha256").update(bytes).digest("hex")};
  await assert.rejects(downloadRemotePayload(invalid,source,{request:async()=>new Response(bytes)}),/schema/);
});
test("same version skips payload; sequence replay, silent source/license changes and wrong identity rejected",()=>{
  const meta=installed();
  assert.equal(remoteUpdateDecision(meta,manifestURL,one.manifest),"current");
  assert.equal(remoteUpdateDecision(meta,manifestURL,two.manifest),"update");
  assert.throws(()=>remoteUpdateDecision({...meta,remote:{...meta.remote,manifest:two.manifest}},manifestURL,one.manifest),/older/);
  const changed=structuredClone(one.manifest);changed.sha256="a".repeat(64);
  assert.throws(()=>remoteUpdateDecision(meta,manifestURL,changed),/without a new release/);
  const license=structuredClone(two.manifest);license.pack.license="New license";
  assert.throws(()=>remoteUpdateDecision(meta,manifestURL,license,{automatic:true}),/Review manually/);
  assert.equal(remoteUpdateDecision(meta,manifestURL,license,{automatic:false}),"update");
});
test("manual check downloads only if new and does not install without review",async()=>{
  const store=mockStore(installed()),srv=server(one);
  let sourceReads=0;const deps={store,release:async()=>core,loadSource:async()=>{sourceReads++;return source;},request:srv.fetch};
  assert.equal((await checkRemoteCandidate(manifestURL,deps)).current,true);
  assert.equal(srv.calls.length,1);assert.equal(sourceReads,0);
  const changed=server(two);
  const candidate=await checkRemoteCandidate(manifestURL,{...deps,request:changed.fetch});
  assert.equal(candidate.pack.version,pack2.version);assert.equal(store.state().metadata.version,pack1.version);
  assert.equal(changed.calls.length,2);
  const denied=server(two);await assert.rejects(checkRemoteCandidate(manifestURL,{...deps,request:denied.fetch,canAccess:async()=>false}),/not granted/);
  assert.equal(denied.calls.length,0);
});
test("automatic checks opt in, are staggered, keep active state and skip unchanged payload",async()=>{
  const store=mockStore(installed()),srv=server(one);let changed=0,status=0,sourceReads=0;
  const deps={store,release:async()=>core,canAccess:async()=>true,loadSource:async()=>{sourceReads++;return source;},request:srv.fetch,notify:async()=>changed++,statusNotify:async()=>status++,now:clock,random:()=>.5};
  const result=await runRemoteChecks(deps);assert.equal(result[0].updated,false);assert.equal(srv.calls.length,1);assert.equal(changed,0);assert.equal(sourceReads,0);
  assert.equal(store.state().metadata.remote.next_check_at,clock+30*86400000);
  assert.deepEqual(await runRemoteChecks(deps),[]);assert.equal(srv.calls.length,1);
  const updateStore=mockStore(installed()),next=server(two);
  const update=await runRemoteChecks({...deps,store:updateStore,request:next.fetch});
  assert.equal(update[0].updated,true);assert.equal(updateStore.state().metadata.enabled,true);assert.equal(updateStore.state().metadata.version,pack2.version);
  assert.equal(updateStore.state().backup.metadata.version,pack1.version);assert.equal(changed,1);
  for(const init of [installed({enabled:false}),installed({auto:false}),installed({due:false}),packMetadata(pack1,true)]){
    const untouched=server(two);assert.deepEqual(await runRemoteChecks({...deps,store:mockStore(init),request:untouched.fetch}),[]);assert.equal(untouched.calls.length,0);
  }
  assert.ok(nextRemoteCheck({now:clock,random:()=>0})>=clock+28*86400000);
  assert.ok(nextRemoteCheck({now:clock,random:()=>1})<=clock+32*86400000);
});
test("failed, revoked or concurrently paused auto update keeps valid pack and retries later",async()=>{
  for(const scenario of ["offline","corrupt","denied","pause"]){
    const store=mockStore(installed()),srv=server(two,{error:scenario==="offline",corrupt:scenario==="corrupt"});
    const req=async(url,opts)=>{
      if(scenario==="pause"&&url===two.manifest.download_url)await store.setRemoteAuto(pack1.pack_id,remoteStamp(store.state().metadata),false,clock);
      return srv.fetch(url,opts);
    };
    const result=await runRemoteChecks({store,release:async()=>core,loadSource:async()=>source,canAccess:async()=>scenario!=="denied",request:req,notify:async()=>assert.fail("must not install"),statusNotify:async()=>{},now:clock,random:()=>.5});
    assert.equal(result[0].updated,false,scenario);assert.equal(store.state().metadata.version,pack1.version,scenario);
    if(scenario==="denied")assert.equal(srv.calls.length,0);
    if(scenario!=="pause")assert.equal(store.state().metadata.remote.next_check_at,clock+6*86400000);
  }
});
test("alarm only exists for active automatic subscriptions and never requests permission",async()=>{
  const event=()=>({listeners:[],addListener(fn){this.listeners.push(fn);}});
  let alarm=null,runs=0,creates=0;const active=mockStore(installed({auto:false}));
  const api={alarms:{onAlarm:event(),get:async()=>alarm,create:async(name,opts)=>{alarm={name,...opts};creates++;},clear:async()=>{alarm=null;}},permissions:{contains:async()=>true,onAdded:event(),onRemoved:event()},runtime:{onInstalled:event(),onStartup:event()},storage:{onChanged:event()}};
  const manager=installRemoteScheduler(api,{store:active,run:async()=>runs++,random:()=>.5});await manager.sync();assert.equal(alarm,null);
  await active.setRemoteAuto(pack1.pack_id,remoteStamp(active.state().metadata),true,clock);await manager.sync();assert.equal(alarm.name,REMOTE_ALARM);assert.equal(alarm.periodInMinutes,1440);assert.equal(creates,1);
  api.alarms.onAlarm.listeners[0]({name:REMOTE_ALARM});await new Promise(r=>setTimeout(r,0));assert.equal(runs,1);
  await active.setEnabled(pack1.pack_id,false);await manager.sync();assert.equal(alarm,null);
});
const JSDOM=process.env.FTH_TEST_DOM_MODULE?(await import(process.env.FTH_TEST_DOM_MODULE)).JSDOM:null;
test("manager stays local by default; explicit origin grant, review, install disabled and later opt-in automatic checks",{skip:!JSDOM},async()=>{
  const dom=new JSDOM("<main></main>"),root=dom.window.document.querySelector("main"),store=mockStore(),srv=server(one);
  const order=[],local={},storage={local:{get:async()=>local,set:async x=>Object.assign(local,x)},onChanged:{addListener(){},removeListener(){}}};
  const perms={request:async p=>{order.push(p);return true;},contains:async()=>true};
  const manager=mountPackManager(root,{store,storage,permissions:perms,release:async()=>core,loadSource:async()=>source,notify:async()=>{},notifyRemote:async()=>{},remoteRequest:srv.fetch});
  const click=label=>{const button=[...root.querySelectorAll("button")].find(b=>b.textContent===label);assert.ok(button,label);button.click();};
  const wait=async(fn)=>{for(let i=0;i<100;i++){if(fn())return;await new Promise(r=>setTimeout(r,10));}assert.fail("timed out waiting for panel");};
  try{
    await manager.ready;assert.equal(srv.calls.length,0);assert.equal(order.length,0);
    root.querySelector(".remote-manifest-url").value=manifestURL;click("Download and review");
    await wait(()=>root.textContent.includes("Install download (disabled)"));
    assert.deepEqual(order[0],{origins:["https://data.basinmap.org/*"]});
    assert.equal(store.state().metadata,undefined);assert.equal(srv.calls.length,2);
    click("Install download (disabled)");await wait(()=>root.textContent.includes("Pack disabled"));
    assert.equal(store.state().metadata.enabled,false);assert.equal(store.state().metadata.remote.auto,false);
    click("Enable pack");await wait(()=>root.textContent.includes("Disable pack"));
    click("Enable automatic updates");await wait(()=>root.textContent.includes("Pause automatic updates"));
    assert.deepEqual(order[1],{permissions:["alarms"],origins:["https://data.basinmap.org/*"]});
    assert.equal(store.state().metadata.remote.auto,true);
    click("Disconnect download source");await wait(()=>!store.state().metadata.remote);assert.equal(store.state().metadata.enabled,true);
  }finally{manager.dispose();dom.window.close();}
});
