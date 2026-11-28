// A small cancellable, prioritized render queue. Never start a second
// render on a page canvas until its previous render promise settles.
export function createRenderQueue({render,release,cancel,maxConcurrent=2,maxCached=3}){
  const pending=new Map(),running=new Map(),cached=new Set();
  let desired=new Set(),generation=0;
  const waiters=[];
  function pump(){
    while(running.size<maxConcurrent&&pending.size){
      const [entry,job]=[...pending].sort((a,b)=>a[1].priority-b[1].priority)[0];
      pending.delete(entry);
      const active=job.generation;
      running.set(entry,job);
      Promise.resolve().then(()=>job.cancelled||active!==generation?false:render(entry,active)).catch(()=>false).then(ok=>{
        running.delete(entry);
        const valid=active===generation&&!job.cancelled&&ok;
        if(valid)cached.add(entry);
        if(active!==generation||job.cancelled||!desired.has(entry)&&!job.keep){cached.delete(entry);release(entry);}
        trim();job.resolve(Boolean(valid));pump();
        if(!running.size&&!pending.size)for(const done of waiters.splice(0))done();
      });
    }
  }
  function trim(){
    for(const entry of cached){
      if(!desired.has(entry)&&!running.has(entry)){cached.delete(entry);release(entry);}
    }
    while(cached.size>maxCached){
      const entry=[...cached].find(e=>!running.has(e));
      if(!entry)break;
      cached.delete(entry);release(entry);
    }
  }
  function request(entry,priority=0,keep=false){
    const active=running.get(entry);
    if(active){
      if(active.generation===generation&&!active.cancelled){active.keep||=keep;return active.promise;}
      return active.promise.then(()=>desired.has(entry)||keep?request(entry,priority,keep):false);
    }
    if(pending.has(entry)){
      const job=pending.get(entry);job.priority=Math.min(job.priority,priority);job.keep||=keep;return job.promise;
    }
    if(cached.has(entry)){cached.delete(entry);cached.add(entry);return Promise.resolve(true);}
    let resolve;const promise=new Promise(r=>resolve=r);
    pending.set(entry,{priority,keep,generation,promise,resolve});pump();return promise;
  }
  function setDesired(entries){
    desired=new Set(entries);
    for(const [entry,job] of pending)if(!desired.has(entry)&&!job.keep){pending.delete(entry);job.resolve(false);}
    for(const [entry,job] of running)if(!desired.has(entry)&&!job.keep&&!job.cancelled){job.cancelled=true;cancel(entry);}
    trim();
    entries.forEach((entry,i)=>{void request(entry,i);});
  }
  function reset(){
    generation++;desired.clear();
    for(const job of pending.values())job.resolve(false);
    pending.clear();
    for(const entry of running.keys())cancel(entry);
    for(const entry of cached)if(!running.has(entry))release(entry);
    cached.clear();
  }
  function settled(){return !running.size&&!pending.size?Promise.resolve():new Promise(r=>waiters.push(r));}
  function retry(entry){cached.delete(entry);if(!running.has(entry))release(entry);return request(entry,0);}
  function configure({maxConcurrent:concurrent,maxCached:cache}){maxConcurrent=concurrent;maxCached=cache;trim();pump();}
  return {request,setDesired,reset,retry,settled,configure,stats:()=>({pending:pending.size,running:running.size,cached:cached.size,generation})};
}

export function canvasPixelRatio(width,height,deviceRatio=1,maxPixels=6_000_000){
  return Math.min(2,deviceRatio||1,Math.sqrt(maxPixels/Math.max(1,width*height)),8192/Math.max(width,height,1));
}
