/* Development-only measurement, injected before page styles by layout-qa-server.py.
 * No layout/font rules, resource loaders, or widget state are changed here. */
(() => {
  'use strict';
  const config = window.__TULOMA_LAYOUT_QA_CONFIG__;
  const started = performance.now();
  const geometryMode = config.measurement !== 'observers-only';
  const topLevel = window === window.top;
  const samples = [], changes = [], shifts = [], errors = [], fontEvents = [];
  const frameTimes = [], paints = [], environment = [];
  const visibility = [{time:started,state:document.visibilityState}];
  const coverageLimits = {firstObservationAfterFcpMs:250,maxObservationGapMs:500};
  let fp = null, fcp = null, ended = false, previous = null, nextSample = 0, inputCount = 0;
  let measurementEnd = null, paintObserver = null, shiftObserver = null;
  const round = n => Math.round(n * 1000) / 1000;
  const rect = element => {
    const r = element.getBoundingClientRect();
    return {x:round(r.x), y:round(r.y + window.scrollY), width:round(r.width), height:round(r.height)};
  };
  const keyFor = node => {
    const element=node.nodeType===3 ? node.parentElement : node;
    return element?.id ? '#'+element.id : (element?.tagName || node.nodeName || 'node').toLowerCase() + (element?.classList?.length ? '.'+[...element.classList].join('.') : '');
  };
  const changed = (a,b) => Math.max(...['x','y','width','height'].map(k => Math.abs(a[k]-b[k])));
  const fonts = () => [...document.fonts].map(f => ({family:f.family,status:f.status,display:f.display,style:f.style,weight:f.weight}));
  const widgets = () => [...document.querySelectorAll('tuloma-orientation-lab,tuloma-numerics-lab,tuloma-los-orientation')];
  const snapshot = () => {
    if (!document.querySelector('h1')) return null;
    const blocks = {};
    for (const selector of ['.top-nav','h1','.lede','.article-header','.article-content','.rail']) {
      const e = document.querySelector(selector);
      if (e) blocks[selector] = rect(e);
    }
    document.querySelectorAll('.article-content h2,.orientation-experiment').forEach((e,i) => {blocks[keyFor(e) + ':' + i] = rect(e);});
    const widgetStates = widgets().map((e,i) => {
      const root = e.shadowRoot;
      blocks['widget-' + i] = rect(e);
      const status = root?.querySelector('[role="status"], [role="alert"], .load-status, .status');
      const state = e.dataset.kernelState || e.getAttribute('data-load-state') || e.getAttribute('aria-busy') || '';
      const body = root?.querySelector('.body');
      const activeBodyControls = body?.querySelectorAll('input:not(:disabled),button:not(:disabled),select:not(:disabled),textarea:not(:disabled)').length || 0;
      const activeSvgButtons = body?.querySelectorAll('svg [role="button"]:not([aria-disabled="true"])').length || 0;
      return {tag:e.tagName.toLowerCase(),rect:rect(e),defined:!!customElements.get(e.tagName.toLowerCase()),
        hasShadow:!!root, state, status:status?.textContent.trim().slice(0,240) || '',
        disabledControls:root?.querySelectorAll('input:disabled,button:disabled,fieldset:disabled').length || 0,
        controls:root?.querySelectorAll('input,button').length || 0,activeBodyControls,activeSvgButtons};
    });
    const h1 = document.querySelector('h1');
    const range = document.createRange();
    range.selectNodeContents(h1);
    const lines = [...range.getClientRects()].map(r => ({x:round(r.x),y:round(r.y+window.scrollY),width:round(r.width),height:round(r.height)}));
    const anchor = location.hash ? document.getElementById(decodeURIComponent(location.hash.slice(1))) : null;
    return {time:round(performance.now()),ready:document.readyState,fontStatus:document.fonts.status, fonts:fonts(), blocks, headingLines:lines,
      widgets:widgetStates, scrollY:round(window.scrollY),anchor:anchor ? {id:anchor.id,top:round(anchor.getBoundingClientRect().top),rect:rect(anchor)} : null,
      overflow:round(document.documentElement.scrollWidth-window.innerWidth),viewport:{width:innerWidth,height:innerHeight}};
  };
  function post(type, data) {
    parent.postMessage({tulomaLayoutQA:true,type,run:config.run,...data}, location.origin);
  }
  function collectPaints(entries) {
    for (const e of entries) {
      paints.push({name:e.name,start:round(e.startTime),paintTime:Number.isFinite(e.paintTime)?round(e.paintTime):null,
        presentationTime:Number.isFinite(e.presentationTime)?round(e.presentationTime):null});
      if (e.name === 'first-paint') fp = e.startTime;
      if (e.name === 'first-contentful-paint') fcp = e.startTime;
    }
  }
  function collectShifts(entries) {
    for (const e of entries) shifts.push({time:round(e.startTime),score:e.value,hadRecentInput:e.hadRecentInput,
      sources:(e.sources || []).map(s => ({node:s.node ? keyFor(s.node) : null,
        previous:{x:round(s.previousRect.x),y:round(s.previousRect.y),width:round(s.previousRect.width),height:round(s.previousRect.height)},
        current:{x:round(s.currentRect.x),y:round(s.currentRect.y),width:round(s.currentRect.width),height:round(s.currentRect.height)}}))});
  }
  try {
    paintObserver = new PerformanceObserver(list => collectPaints(list.getEntries()));
    paintObserver.observe({type:'paint',buffered:true});
  } catch { /* Report unsupported capabilities, do not manufacture a score. */ }
  let layoutShiftSupported = false;
  try {
    shiftObserver = new PerformanceObserver(list => collectShifts(list.getEntries()));
    shiftObserver.observe({type:'layout-shift',buffered:true});
    layoutShiftSupported = PerformanceObserver.supportedEntryTypes.includes('layout-shift');
  } catch { /* See capability flag in final report. */ }
  for (const type of ['loading','loadingdone','loadingerror']) document.fonts.addEventListener(type, () => {
    fontEvents.push({time:round(performance.now()),type,fonts:fonts()});
  });
  addEventListener('error', e => errors.push({time:round(performance.now()),kind:e.target !== window ? 'resource' : 'script',
    message:e.message || 'Resource failed',url:e.target?.src || e.target?.href || e.filename || ''}), true);
  addEventListener('unhandledrejection', e => errors.push({time:round(performance.now()),kind:'unhandledrejection',message:String(e.reason)}));
  for (const type of ['pointerdown','keydown','touchstart','wheel']) addEventListener(type, () => inputCount++, {passive:true});
  addEventListener('visibilitychange', () => {if (!ended) visibility.push({time:round(performance.now()),state:document.visibilityState});});
  addEventListener('message', e => {
    if (!ended && !topLevel && e.origin===location.origin && e.source===parent && e.data?.tulomaLayoutQA && e.data.type==='environment' && e.data.run===config.run) {
      environment.push({time:round(performance.now()),...e.data.environment});
    }
  });
  function poll(now) {
    if (ended) return;
    frameTimes.push(round(performance.now()));
    if (now >= nextSample) {
      nextSample = now + (now-started < 800 ? 16 : 80);
      // The control mode deliberately makes no geometry/style reads until the
      // measurement interval has ended. rAF timestamps still expose coverage.
      const s = geometryMode ? snapshot() : null;
      if (s) {
        samples.push(s);
        if (previous) for (const [key,r] of Object.entries(s.blocks)) {
          const p = previous.blocks[key];
          const delta = p && changed(p,r);
          if (delta > 0.25) changes.push({time:s.time,key,delta:round(delta),before:p,after:r});
        }
        previous = s;
        if (samples.length === 1 || samples.length % 8 === 0) post('progress',{elapsed:round(now-started),fonts:s.fontStatus,widgets:s.widgets.map(w=>({tag:w.tag,state:w.state,hasShadow:w.hasShadow,status:w.status})),changeCount:changes.length});
      }
      if (!geometryMode && (frameTimes.length===1 || frameTimes.length%30===0)) post('progress',{elapsed:round(now-started),fonts:document.fonts.status,widgets:[],changeCount:null});
    }
    requestAnimationFrame(poll);
  }
  function summarize() {
    const final = snapshot();
    // A terminal snapshot is useful for the final UI state, but cannot repair
    // a missing sampling interval or serve as the first observed frame.
    const first = geometryMode && fcp!==null ? samples.find(s => s.time >= fcp) || null : null;
    const sampleTimes = samples.map(s=>s.time);
    const observationTimes = (geometryMode ? sampleTimes : frameTimes).filter(t=>fcp!==null && t>=fcp);
    const firstObservationDelay = observationTimes.length ? observationTimes[0]-fcp : null;
    const observationGaps = observationTimes.slice(1).map((t,i)=>t-observationTimes[i]);
    if (observationTimes.length) observationGaps.push(measurementEnd-observationTimes.at(-1));
    const maxObservationGap = observationGaps.length ? Math.max(...observationGaps) : null;
    const coverageProblems = [];
    if (fcp===null) coverageProblems.push('No First Contentful Paint entry');
    if (firstObservationDelay===null || firstObservationDelay>coverageLimits.firstObservationAfterFcpMs) coverageProblems.push('First observation after FCP missing or more than 250 ms late');
    if (maxObservationGap===null || maxObservationGap>coverageLimits.maxObservationGapMs) coverageProblems.push('Observation gap exceeds 500 ms or no observation interval');
    if (visibility.some(e=>e.state!=='visible')) coverageProblems.push('Document was not continuously visible');
    if (!topLevel && (!environment.length || environment.some(e=>!e.isIntersecting || e.parentVisibility!=='visible'))) coverageProblems.push('Iframe visibility was missing or interrupted');
    if (!layoutShiftSupported) coverageProblems.push('Layout Shift API unavailable');
    const observationComplete = coverageProblems.length===0;
    if (geometryMode && final) samples.push(final);
    let maxSession = 0, session = 0, sessionStart = 0, last = -Infinity;
    for (const shift of shifts.filter(s => !s.hadRecentInput)) {
      if (shift.time-last >= 1000 || shift.time-sessionStart >= 5000) {session = 0;sessionStart = shift.time;}
      session += shift.score; last=shift.time; maxSession=Math.max(maxSession,session);
    }
    const deltas = {};
    if (first) for (const sample of samples.filter(s => s.time >= first.time)) {
      for (const [key,r] of Object.entries(sample.blocks)) {
        if (!first.blocks[key]) continue;
        deltas[key] = Math.max(deltas[key] || 0, changed(first.blocks[key], r));
      }
    }
    const initialViewport = first ? Object.keys(first.blocks).filter(k => {
      const r=first.blocks[k];
      return r.y+r.height > first.scrollY && r.y < first.scrollY+first.viewport.height && k !== '.article-content';
    }) : [];
    let headingMaxDelta=0, headingLineCountChanged=false;
    if(first) for(const s of samples.filter(s=>s.time>=first.time)) {
      if(s.headingLines.length!==first.headingLines.length) headingLineCountChanged=true;
      for(let i=0;i<Math.min(s.headingLines.length,first.headingLines.length);i++) headingMaxDelta=Math.max(headingMaxDelta,changed(s.headingLines[i],first.headingLines[i]));
    }
    const firstViewportMaxDelta = Math.max(0,...initialViewport.map(k=>deltas[k] || 0));
    const widgetDeltas = Object.fromEntries(Object.entries(deltas).filter(([k])=>k.startsWith('widget-')).map(([k,v])=>[k,round(v)]));
    const maths = [...document.querySelectorAll('math')].map((e,i)=>({index:i,display:e.getAttribute('display') || 'inline',text:e.textContent.slice(0,100),rect:rect(e),font:getComputedStyle(e).fontFamily}));
    const resources = performance.getEntriesByType('resource').filter(r=>/\.(?:woff2?|ttf|otf|wasm)(?:\?|$)|orientation\.js/.test(r.name)).map(r=>({url:r.name,start:round(r.startTime),end:round(r.responseEnd),duration:round(r.duration),transfer:r.transferSize,encoded:r.encodedBodySize,decoded:r.decodedBodySize}));
    const scriptErrors = errors.filter(e=>e.kind === 'script' || e.kind === 'unhandledrejection');
    const unsafeLoadingControls = samples.flatMap(s=>s.widgets.filter(w=>['static','pending','error'].includes(w.state)&&(w.activeBodyControls||w.activeSvgButtons)).map(w=>({time:s.time,tag:w.tag,state:w.state,activeBodyControls:w.activeBodyControls,activeSvgButtons:w.activeSvgButtons})));
    return {config,browser:{userAgent:navigator.userAgent,devicePixelRatio:window.devicePixelRatio,language:navigator.language},capturedAt:new Date().toISOString(),
      measurement:{methodVersion:2,mode:geometryMode?'geometry':'observers-only',context:topLevel?'top-level':'iframe',durationMs:round(measurementEnd-started),
        firstPaint:fp===null?null:round(fp),firstContentfulPaint:fcp===null ? null : round(fcp),paints,samples:sampleTimes.length,sampleTimes,frameTimes,
        firstSampleAfterFcpMs:first&&fcp!==null?round(first.time-fcp):null,
        firstObservationAfterFcpMs:firstObservationDelay===null?null:round(firstObservationDelay),
        maxObservationGapMs:maxObservationGap===null?null:round(maxObservationGap),coverageLimits,coverageProblems,visibility,environment,
        layoutShiftSupported,inputCount,
        note:'Raw CLS retains all browser entries without recent input, including entries before FCP. Geometry starts at the first available sampled frame at/after FCP; coverage limits (250/500 ms) are QA assumptions, not Web Vitals rules. Observers-only reads geometry only after measurement ends. Resource delays/cache headers are local simulations.'},
      checks:{observationComplete,firstViewportStable:geometryMode&&first ? firstViewportMaxDelta<=0.5 : null,firstViewportMaxDelta:geometryMode&&first?round(firstViewportMaxDelta):null,
        headingLinesStable:geometryMode&&first?!headingLineCountChanged&&headingMaxDelta<=0.5:null,headingMaxDelta:geometryMode&&first?round(headingMaxDelta):null,headingLineCountChanged:geometryMode&&first?headingLineCountChanged:null,
        widgetsStable:geometryMode&&first?Math.max(0,...Object.values(widgetDeltas))<=0.5:null,widgetDeltas,
        noPageOverflow:final ? final.overflow<=1 : false,
        mathPresent:maths.length>0 && maths.every(m=>m.rect.height>0 && m.rect.width>0),
        noUnhandledScriptErrors:scriptErrors.length===0,
        loadingControlsSafe:geometryMode&&first?unsafeLoadingControls.length===0:null,
        anchorVisible:!location.hash || !!final?.anchor && final.anchor.top>=-1 && final.anchor.top<innerHeight,
        inputFree:inputCount===0},
      cls:layoutShiftSupported ? round(maxSession) : null,clsExact:layoutShiftSupported ? maxSession : null,
      deltas:Object.fromEntries(Object.entries(deltas).map(([k,v])=>[k,round(v)])),first,final,changes:changes.slice(0,160),shifts,fontEvents,errors,unsafeLoadingControls,resources,maths};
  }
  function finish() {
    if (ended) return;
    ended=true;
    measurementEnd=performance.now();
    if (paintObserver) {collectPaints(paintObserver.takeRecords());paintObserver.disconnect();}
    if (shiftObserver) {collectShifts(shiftObserver.takeRecords());shiftObserver.disconnect();}
    const report=summarize();
    const output=document.createElement('script');
    output.type='application/json';output.id='layout-qa-report';output.textContent=JSON.stringify(report);
    document.documentElement.append(output);
    if (topLevel) {
      // Added only after observers have stopped and the report is complete.
      const download=document.createElement('button');
      download.type='button';download.id='layout-qa-download';download.textContent='Скачать JSON проверки';
      download.style.cssText='position:fixed;right:12px;bottom:12px;z-index:2147483647;padding:10px 16px;border:1px solid #52738f;border-radius:6px;background:#183c5b;color:white;font:15px/1.4 system-ui,sans-serif;cursor:pointer';
      download.addEventListener('click',()=>{
        const link=document.createElement('a');
        const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));
        link.href=url;link.download=`tuloma-layout-qa-${config.profile}-${config.measurement||'geometry'}-${config.run}.json`;
        link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
      });
      document.documentElement.append(download);
    }
    post('result',{report});
  }
  post('ready',{});
  requestAnimationFrame(poll);
  setTimeout(finish, config.duration);
  addEventListener('pagehide', () => {ended=true;},{once:true});
})();
