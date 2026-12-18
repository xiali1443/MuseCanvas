/* Disposable QA page-init instrumentation only. Never import in production.
 * Observe native allocation/deletion calls and real scheduled audio sources.
 * Retain counters and weak references, not media, WebGL handles, or canvases.
 * API lifecycle counters are NOT GPU memory or proof of physical deallocation.
 */
(() => {
  'use strict';
  const key = '__museV09NativeProbe';
  if (window[key]) return;
  const weak = typeof WeakRef === 'function', MAX_CONTEXTS = 512, MAX_AUDIO = 4096;
  const ref = value => weak && value ? new WeakRef(value) : null;
  const deref = r => r ? r.deref() : undefined;
  const scheme = [
    ['buffer', 'createBuffer', 'deleteBuffer'],
    ['texture', 'createTexture', 'deleteTexture'],
    ['program', 'createProgram', 'deleteProgram'],
    ['shader', 'createShader', 'deleteShader'],
    ['framebuffer', 'createFramebuffer', 'deleteFramebuffer'],
    ['renderbuffer', 'createRenderbuffer', 'deleteRenderbuffer'],
    ['vertexArray', 'createVertexArray', 'deleteVertexArray'],
    ['query', 'createQuery', 'deleteQuery'],
    ['sampler', 'createSampler', 'deleteSampler'],
    ['sync', 'fenceSync', 'deleteSync'],
    ['transformFeedback', 'createTransformFeedback', 'deleteTransformFeedback'],
  ];
  const names = scheme.map(x => x[0]);
  const zero = () => Object.fromEntries(names.map(x => [x, 0]));
  const records = [], contexts = new WeakMap();
  let overflowContexts = 0, overflowAudio = 0, nextContextId = 0, nextAudioId = 0;
  const patched = [], unavailable = [];
  function nativeWrap(proto, name, factory) {
    if (!proto) { unavailable.push(name + ': no prototype'); return; }
    const d = Object.getOwnPropertyDescriptor(proto, name);
    // Don't shadow inherited methods (the original owner is patched below).
    if (!d || typeof d.value !== 'function') return;
    if (!d.configurable && !d.writable) { unavailable.push(name + ': read-only'); return; }
    try {
      Object.defineProperty(proto, name, {...d, value: factory(d.value)});
      patched.push((proto.constructor?.name ?? 'prototype') + '.' + name);
    } catch (e) { unavailable.push(name + ': ' + String(e)); }
  }
  function ensureContext(gl) {
    if (!gl) return null;
    let r = contexts.get(gl);
    if (r) return r;
    r = {
      id: ++nextContextId, gl: ref(gl), canvas: ref(gl.canvas),
      backend: (typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext) ? 'webgl2' : 'webgl1',
      timeCreated: performance.now(), lostSeen: 0, restoredSeen: 0,
      created: zero(), deleted: zero(), liveEstimate: zero(), invalidatedOnLoss: zero(),
      objects: new WeakMap(),
    };
    contexts.set(gl, r);
    if (records.length < MAX_CONTEXTS) records.push(r); else overflowContexts++;
    // No listener closes over gl/canvas; only numeric metadata and weak refs.
    const c = gl.canvas;
    c?.addEventListener?.('webglcontextlost', () => {
      r.lostSeen++;
      for (const n of names) { r.invalidatedOnLoss[n] += r.liveEstimate[n]; r.liveEstimate[n] = 0; }
      r.objects = new WeakMap();
    });
    c?.addEventListener?.('webglcontextrestored', () => { r.restoredSeen++; });
    return r;
  }
  function observeCanvas(proto) {
    nativeWrap(proto, 'getContext', original => function(...args) {
      const answer = Reflect.apply(original, this, args);
      if (answer && ['webgl', 'experimental-webgl', 'webgl2'].includes(String(args[0]).toLowerCase())) ensureContext(answer);
      return answer;
    });
  }
  observeCanvas(window.HTMLCanvasElement?.prototype);
  observeCanvas(window.OffscreenCanvas?.prototype);
  for (const proto of [window.WebGLRenderingContext?.prototype, window.WebGL2RenderingContext?.prototype]) {
    for (const [kind, create, remove] of scheme) {
      nativeWrap(proto, create, original => function(...args) {
        const result = Reflect.apply(original, this, args);
        if (result && typeof result === 'object') {
          const r = ensureContext(this);
          if (!r.objects.has(result)) {
            r.objects.set(result, kind); r.created[kind]++; r.liveEstimate[kind]++;
          }
        }
        return result;
      });
      nativeWrap(proto, remove, original => function(...args) {
        const result = Reflect.apply(original, this, args);
        const r = contexts.get(this), obj = args[0];
        if (r && obj && r.objects.get(obj) === kind) {
          r.objects.delete(obj); r.deleted[kind]++; r.liveEstimate[kind] = Math.max(0, r.liveEstimate[kind] - 1);
        }
        return result;
      });
    }
  }
  const audio = [], nodes = new WeakMap();
  function observeSource(node) {
    if (!node || !(typeof AudioContext !== 'undefined' && node.context instanceof AudioContext)) return null;
    let a = nodes.get(node);
    if (a) return a;
    a = {id: ++nextAudioId, node: ref(node), ctx: ref(node.context), createdAt: performance.now(), started: null, endedAt: null, stoppedAt: null};
    if (audio.length < MAX_AUDIO) audio.push(a); else overflowAudio++;
    nodes.set(node, a);
    node.addEventListener('ended', () => { a.endedAt = performance.now(); });
    return a;
  }
  nativeWrap(window.BaseAudioContext?.prototype, 'createBufferSource', original => function (...args) {
    const result = Reflect.apply(original, this, args); observeSource(result); return result;
  });
  // Web Audio exposes start either directly on AudioBufferSourceNode or on
  // AudioScheduledSourceNode. The native start overload and scheduling are
  // preserved, and only actual real-time AudioBufferSourceNode starts tracked.
  for (const proto of [window.AudioBufferSourceNode?.prototype, window.AudioScheduledSourceNode?.prototype]) {
    nativeWrap(proto, 'start', original => function(...args) {
      const a = typeof AudioBufferSourceNode !== 'undefined' && this instanceof AudioBufferSourceNode ? observeSource(this) : null;
      const before = this.context?.currentTime;
      const result = Reflect.apply(original, this, args);
      if (a && !a.started) {
        const after = this.context.currentTime, requested = Number(args[0] ?? 0);
        a.started = {
          requestedContextTime: requested, contextTimeBefore: before, contextTimeAfter: after,
          // App's actual scheduled start; late starts conservatively anchored
          // at the earliest observed currentTime in the native call bracket.
          effectiveContextTime: Math.max(requested, before), offset: Number(args[1] ?? 0),
          durationArgument: args.length >= 3 ? Number(args[2]) : null, performanceTimeMs: performance.now(),
          bufferDuration: Number(this.buffer?.duration ?? 0), loop: this.loop,
          loopStart: this.loopStart, loopEnd: this.loopEnd,
          playbackRate: this.playbackRate.value, detune: this.detune.value,
        };
      }
      return result;
    });
    nativeWrap(proto, 'stop', original => function(...args) {
      const result = Reflect.apply(original, this, args), a = nodes.get(this);
      if (a) {
        a.stoppedAt = {performanceTimeMs: performance.now(), contextTime: this.context.currentTime,
          requestedContextTime: Number(args[0] ?? 0)};
      }
      return result;
    });
  }
  function liveAudio() {
    const active = audio.filter(a => {
      const n=deref(a.node), c=deref(a.ctx);
      if (!n || !c || !a.started || a.endedAt !== null || c.state !== 'running') return false;
      if (a.stoppedAt && c.currentTime >= Math.max(a.stoppedAt.contextTime, a.stoppedAt.requestedContextTime)) return false;
      if (!n.loop && c.currentTime - a.started.effectiveContextTime + a.started.offset >= a.started.bufferDuration + .05) return false;
      return true;
    });
    return active.at(-1) ?? null;
  }
  function samplingClock() {
    const r = liveAudio();
    if (!r) return {available:false,reason:weak ? 'no current active real-time buffer source' : 'WeakRef unavailable'};
    const c=deref(r.ctx), n=deref(r.node), s=r.started, ct = c.currentTime, now = performance.now();
    const rate = n.playbackRate.value*Math.pow(2, n.detune.value/1200);
    let stamp=null;
    try { if (typeof c.getOutputTimestamp==='function') stamp=c.getOutputTimestamp(); } catch {}
    const valid = stamp && Number.isFinite(stamp.contextTime) && Number.isFinite(stamp.performanceTime) &&
      stamp.contextTime > 0 && stamp.performanceTime > 0 &&
      Math.abs(now-stamp.performanceTime) < 500 && stamp.contextTime <= ct + .05 && ct - stamp.contextTime < .50;
    const predicted = valid ? stamp.contextTime+(now-stamp.performanceTime)/1000 : null;
    const plausible = predicted!==null && predicted>=0 && predicted<=ct+.050 && ct-predicted<.50;
    const timeAt = t => {
      let v=s.offset+(t-s.effectiveContextTime)*rate;
      if (n.loop && n.loopEnd>n.loopStart && v>=n.loopEnd) {
        v=n.loopStart+((v-n.loopStart)%(n.loopEnd-n.loopStart)+(n.loopEnd-n.loopStart))%(n.loopEnd-n.loopStart);
      }
      return Math.max(0,Math.min(s.bufferDuration,v));
    };
    return {
      available:true, sourceId:r.id, activeSources:audio.filter(a => a.id===r.id || (a.started && a.endedAt===null && !a.stoppedAt && deref(a.ctx)?.state==='running')).length,
      performanceTimeMs:now, contextTime:ct, logicalMediaTime:timeAt(ct),
      outputEstimateAvailable:!!plausible,
      estimatedAudibleMediaTime:plausible ? timeAt(predicted) : null,
      outputTimestamp:stamp?{contextTime:stamp.contextTime,performanceTime:stamp.performanceTime}:null,
      outputLatencySec:Number.isFinite(c.outputLatency)?c.outputLatency:null,
      baseLatencySec:Number.isFinite(c.baseLatency)?c.baseLatency:null,
      nativeStart:{...s}, unitRate:rate===1, rate, loop:n.loop, loopStart:n.loopStart, loopEnd:n.loopEnd,
      bufferDuration:s.bufferDuration, startBracketMs:Math.max(0,(s.contextTimeAfter-s.contextTimeBefore)*1000),
    };
  }
  const visibility = [{at:performance.now(),hidden:document.hidden,state:document.visibilityState}];
  document.addEventListener('visibilitychange', () => {
    if (visibility.length<512) visibility.push({at:performance.now(),hidden:document.hidden,state:document.visibilityState});
  });
  function snapshot() {
    const list = records.map(r => {
      const gl=deref(r.gl), canvas=deref(r.canvas);
      let lost=null;
      try { if (gl) lost=gl.isContextLost(); } catch {}
      return {
        id:r.id, backend:r.backend, allocationObservedMs:r.timeCreated,
        reachable:weak?!!gl:null, canvasReachable:weak?!!canvas:null,
        connected:canvas&&'isConnected' in canvas?canvas.isConnected:null,
        canvasTestId:canvas?.dataset?.testid??null, contextLost:lost,
        lostSeen:r.lostSeen, restoredSeen:r.restoredSeen,
        created:{...r.created},deleted:{...r.deleted},liveEstimate:{...r.liveEstimate},invalidatedOnLoss:{...r.invalidatedOnLoss},
        // Detached export canvases can still be reachable until native/JS GC.
        // A lost context invalidates resource usability, not a VRAM byte measure.
      };
    });
    return {
      weakRefSupported:weak, patched:[...patched], unavailable:[...unavailable],
      contextRecords:list, observedContexts:nextContextId, overflowContexts, overflowAudio,
      activeAudioClock:samplingClock(),
      audioLifecycle:{sourcesObserved:nextAudioId, observedStarts:audio.filter(a=>a.started).length,
        observedStops:audio.filter(a=>a.stoppedAt).length, observedEnded:audio.filter(a=>a.endedAt!==null).length,
        reachableSources:weak?audio.filter(a=>deref(a.node)).length:null},
      visibility:[...visibility],
      caveat:'JavaScript page-thread native API observation only; workers, driver internals, deferred deletion, allocation sizes and physical GPU memory are not measured.'
    };
  }
  Object.defineProperty(window, key, {value:Object.freeze({snapshot,samplingClock}),configurable:false,writable:false});
})();
