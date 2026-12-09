(function(){
  var root = document.getElementById('tmerge-anim');
  if (!root || root.dataset.ready) return; root.dataset.ready = '1';
  var NS = 'http://www.w3.org/2000/svg';
  var svg = root.querySelector('svg'), say = root.querySelector('.tm-say'), titleEl = root.querySelector('.tm-title');
  var X0 = 104, X1 = 668, TMAX = 10.4, SERIAL_END = 9.94;
  function sx(t){ return X0 + (X1 - X0) * t / TMAX; }
  var BH = 18, HEADY = 36;
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Timelines follow Figure 4 of the paper (illustrative time units, not measurements).
  function draftB(staleAt, lane){ return [
    {k:'model', lane:lane, a:0, b:1.2, t:'m₁'}, {k:'tool', lane:lane, a:1.2, b:1.32},
    {k:'model', lane:lane, a:1.32, b:2.9, t:'m₂'}, {k:'tool', lane:lane, a:2.9, b:3.02, t:'read x'},
    {k:'model', lane:lane, a:3.02, b:4.42, t:'m₃', staleAt:staleAt}, {k:'tool', lane:lane, a:4.42, b:4.54},
    {k:'model', lane:lane, a:4.54, b:5.34, t:'m₄', staleAt:staleAt}
  ]; }
  function branchA(lane){ return [
    {k:'model', lane:lane, a:0, b:1.9, t:'a₁'}, {k:'tool', lane:lane, a:1.9, b:2.02, t:'write x'},
    {k:'model', lane:lane, a:2.02, b:4.4, t:'a₂'}
  ]; }
  function redo(lane, s, fenceAt){ var f = fenceAt; return [
    {k:'reuse', lane:lane, a:s, t:'m₁, m₂ reused', fenceAt:f}, {k:'tool', lane:lane, a:s+0.05, b:s+0.17, fenceAt:f},
    {k:'reuse', lane:lane, a:s+0.22, fenceAt:f}, {k:'tool', lane:lane, a:s+0.27, b:s+0.39, changed:true, fenceAt:f},
    {k:'model', lane:lane, a:s+0.39, b:s+1.79, t:'m₃′', fenceAt:f}, {k:'tool', lane:lane, a:s+1.79, b:s+1.91, fenceAt:f},
    {k:'model', lane:lane, a:s+1.91, b:s+2.71, t:'m₄′', fenceAt:f}
  ]; }
  var LANES2 = [{y:82, name:'Branch A'}, {y:126, name:'Branch B'}];
  var LANES3 = [{y:80, name:'Branch A'}, {y:122, name:'Branch B', sub:'draft'}, {y:166, name:'', sub:'redo'}];
  var MODES = [
    {name:'(a) Serial (baseline)', lanes:LANES2, end:9.94,
     items: branchA(0).concat([
      {k:'model', lane:1, a:4.5, b:5.7, t:'m₁'}, {k:'tool', lane:1, a:5.7, b:5.82, t:'read y'},
      {k:'model', lane:1, a:5.82, b:7.4, t:'m₂'}, {k:'tool', lane:1, a:7.4, b:7.52, t:'read x'},
      {k:'model', lane:1, a:7.52, b:8.92, t:'m₃'}, {k:'tool', lane:1, a:8.92, b:9.04, t:'write z'},
      {k:'model', lane:1, a:9.04, b:9.84, t:'m₄'},
      {k:'pub', lane:0, a:4.4, at:4.5, v:'H₁'}, {k:'pub', lane:1, a:9.84, at:9.94, v:'H₂'}]),
     say:[[0,'Serial execution: branch B cannot start until branch A has finished and published.'],
          [1.95,'A writes <i>x</i>.'],
          [4.5,'A publishes version H₁ of the workspace. Only now does B start.'],
          [7.45,'B reads <i>x</i> and sees A’s value. Every model call runs one after another.'],
          [9.94,'B publishes H₂. This is the baseline time that the other modes are compared against.']]},
    {name:'(b) Replay at publication', lanes:LANES3, end:8.38,
     items: branchA(0).concat(draftB(5.47, 1), [{k:'x', lane:1, a:5.47}], redo(2, 5.62), [
      {k:'pub', lane:0, a:4.4, at:4.5, v:'H₁'}, {k:'pub', lane:2, a:8.33, at:8.38, v:'H₂'}]),
     say:[[0,'Both branches start at once, each in its own <b>fork</b> of the live workspace.'],
          [2.95,'B’s <b>draft</b> reads <i>x</i> in its fork, before A’s write is published.'],
          [4.5,'A finishes first and publishes H₁, which changes <i>x</i>.'],
          [5.47,'B’s draft finishes, but it read the old <i>x</i>, so it <b>fails validation</b>.'],
          [5.62,'<b>Validated replay</b>: TMerge re-runs B’s tool calls on H₁. Their results are unchanged, so the replies m₁, m₂ are reused at tool speed.'],
          [5.92,'Now <i>read x</i> returns A’s value, so the next request differs, and TMerge calls the model again: m₃′, m₄′.'],
          [8.38,'B publishes H₂, {P} sooner than serial.']]},
    {name:'(c) Early invalidation', lanes:LANES3, end:7.33,
     items: branchA(0).concat(draftB(4.5, 1), [{k:'x', lane:1, a:5.47}], redo(2, 4.57), [
      {k:'pub', lane:0, a:4.4, at:4.5, v:'H₁'}, {k:'pub', lane:2, a:7.28, at:7.33, v:'H₂'}]),
     say:[[0,'Same start: two drafts, each in its own fork.'],
          [2.95,'B’s draft reads <i>x</i>. TMerge records what each draft observed.'],
          [4.5,'A publishes H₁. B’s draft has read <i>x</i>, which H₁ changed, so TMerge starts B’s <b>redo right away</b>, without waiting for the draft to finish.'],
          [4.62,'The redo reuses m₁, m₂, then calls the model afresh after the changed <i>read x</i>.'],
          [5.47,'The stale draft ends and is dropped, but the redo is already well along.'],
          [7.33,'B publishes H₂, {P} sooner than serial.']]},
    {name:'(d) TMerge: speculative reordering', lanes:LANES3, end:5.80,
     items: branchA(0).concat(draftB(null, 1), redo(2, 4.57, 5.80), [
      {k:'note', lane:0, a:4.92, t:'held'},
      {k:'reuse', lane:0, a:5.47, t:'a₁, a₂ reused', below:true}, {k:'tool', lane:0, a:5.52, b:5.64}, {k:'reuse', lane:0, a:5.69},
      {k:'pub', lane:1, a:5.32, at:5.38, v:'H₁', side:'end'}, {k:'pub', lane:0, a:5.70, at:5.80, v:'H₂', side:'start'},
      {k:'ghost', lane:2, a:5.80, b:7.28, at:5.80, t:'A-first order: fenced'}]),
     say:[[0,'Same start: two drafts, each in its own fork.'],
          [4.4,'A finishes first. Publishing A first would force B to redo m₃ and m₄…'],
          [4.57,'…so TMerge <b>also tries the opposite order</b>. It holds A and keeps the A-first redo of B running as a backup.'],
          [5.38,'B’s draft finishes and publishes first as H₁. Its reads are valid in the order B, then A.'],
          [5.47,'A is replayed on H₁. Nothing A observed has changed, so <b>every reply is reused</b> and no model call runs again.'],
          [5.80,'A publishes H₂. The backup order is fenced off and discarded. Done {P} sooner than serial.']]}
  ];

  function el(name, attrs, parent){ var e = document.createElementNS(NS, name); for (var k in attrs) e.setAttribute(k, attrs[k]); (parent||svg).appendChild(e); return e; }
  function txt(x, y, s, cls, anchor, parent){ var e = el('text', {x:x, y:y, 'class':cls||'', 'text-anchor':anchor||'middle'}, parent); e.textContent = s; return e; }
  function pct(m){ return Math.round(100 * (1 - m.end / SERIAL_END)) + '%'; }

  // Summary of finish times.
  var sumBox = root.querySelector('.tm-summary'), sumFill = [], sumVal = [];
  var sumHead = document.createElement('div'); sumHead.className = 'tm-sumhead'; sumHead.textContent = 'Time until both branches have published (relative to serial)'; sumBox.appendChild(sumHead);
  MODES.forEach(function(m, i){
    var row = document.createElement('div'); row.className = 'tm-sumrow' + (i === 3 ? ' tm-best' : '');
    row.innerHTML = '<span class="tm-sumlab"></span><span class="tm-sumbar"><span class="tm-sumfill"></span></span><span class="tm-sumval"></span>';
    row.querySelector('.tm-sumlab').textContent = m.name.replace(/^\([a-d]\) /, '').replace(': speculative reordering', '');
    sumBox.appendChild(row); sumFill.push(row.querySelector('.tm-sumfill')); sumVal.push(row.querySelector('.tm-sumval'));
  });
  function markDone(i){ var m = MODES[i]; sumFill[i].style.width = (100 * m.end / SERIAL_END).toFixed(1) + '%';
    sumVal[i].textContent = i === 0 ? 'baseline' : pct(m) + ' sooner'; }

  var cur = 0, t = 0, playing = false, playAll = false, last = 0, holdUntil = 0, saidIdx = -1;
  function draw(){
    var m = MODES[cur]; while (svg.firstChild) svg.removeChild(svg.firstChild);
    var H = m.lanes.length === 2 ? 156 : 204; svg.setAttribute('viewBox', '0 0 700 ' + H);
    // Head (the committed workspace) and its versions.
    txt(X0 - 10, HEADY + 4, 'Head', '', 'end');
    el('line', {x1:sx(0), y1:HEADY, x2:sx(Math.min(t, m.end)), y2:HEADY, 'class':'tm-head'});
    m.lanes.forEach(function(L){
      if (L.name) txt(L.sub ? X0 - 44 : X0 - 10, L.y + 4, L.name, '', 'end');
      if (L.sub) txt(X0 - 10, L.y + 4, L.sub, 'tm-lab tm-muted', 'end');
    });
    if (cur > 0) { el('line', {x1:sx(SERIAL_END), y1:HEADY - 14, x2:sx(SERIAL_END), y2:H - 8, 'class':'tm-serial-end'});
      txt(sx(SERIAL_END), HEADY - 18, 'serial ends', 'tm-lab tm-muted'); }
    m.items.forEach(function(it){
      var L = m.lanes[it.lane], y = L ? L.y : 0, fenced = it.fenceAt != null && t >= it.fenceAt;
      if (it.k === 'model' || it.k === 'tool') {
        if (fenced && it.a >= it.fenceAt) {
          el('rect', {x:sx(it.a), y:y - BH/2, width:Math.max(1.5, sx(it.b) - sx(it.a)), height:BH, rx:2, 'class':'tm-ghost'});
          if (it.t && it.k === 'model') txt((sx(it.a) + sx(it.b)) / 2, y + 4, it.t, 'tm-lab tm-muted');
          return;
        }
        if (t <= it.a) return;
        var end = Math.min(t, it.b); if (it.fenceAt != null) end = Math.min(end, it.fenceAt);
        if (end <= it.a) return;
        var cls = it.k === 'model' ? 'tm-model' : 'tm-tool';
        if (it.staleAt != null && t >= it.staleAt) cls += ' tm-stale';
        if (fenced) cls += ' tm-fenced';
        el('rect', {x:sx(it.a), y:y - BH/2, width:Math.max(1.5, sx(end) - sx(it.a)), height:BH, rx:2, 'class':cls});
        if (fenced && it.b > it.fenceAt) el('rect', {x:sx(it.fenceAt), y:y - BH/2, width:sx(it.b) - sx(it.fenceAt), height:BH, rx:2, 'class':'tm-ghost'});
        if (it.t && it.k === 'model' && sx(end) - sx(it.a) > 18) txt((sx(it.a) + sx(end)) / 2, y + 4, it.t, 'tm-lab' + (fenced ? ' tm-muted' : ''));
        if (it.t && it.k === 'tool') txt((sx(it.a) + sx(it.b)) / 2, y - BH/2 - 4, it.t, 'tm-lab');
        if (it.changed && !fenced) txt(sx(it.a) - 2, y + BH/2 + 12, 'read x: changed', 'tm-lab tm-red', 'start');
        if (it.changed && fenced && sx(it.b) - sx(it.a) > 0) {}
      } else if (it.k === 'reuse') {
        if (t < it.a) return;
        el('line', {x1:sx(it.a), y1:y - 12, x2:sx(it.a), y2:y + 12, 'class':'tm-reuse' + (fenced ? ' tm-fenced' : '')});
        if (it.t) txt(sx(it.a) - 5, it.below ? y + 24 : y + 4, it.t, 'tm-lab' + (fenced ? ' tm-muted' : ''), it.below ? 'start' : 'end');
      } else if (it.k === 'x') {
        if (t < it.a) return; txt(sx(it.a) + 8, y + 6, '✕', 'tm-red', 'middle');
      } else if (it.k === 'note') {
        if (t < it.a) return; txt(sx(it.a), y + 4, it.t, 'tm-lab tm-muted');
      } else if (it.k === 'ghost') {
        if (t < it.at) return; txt(sx(it.b) + 6, y + 4, it.t, 'tm-lab tm-muted', 'start');
      } else if (it.k === 'pub') {
        if (t < it.at) return; var fy = L.y - BH/2;
        el('path', {d:'M' + sx(it.a) + ' ' + fy + ' L' + sx(it.at) + ' ' + (HEADY + 4), 'class':'tm-pub', 'marker-end':'url(#tm-arrow)'});
        el('circle', {cx:sx(it.at), cy:HEADY, r:4, 'class':'tm-ver'});
        txt(sx(it.at) + (it.side === 'end' ? -4 : it.side === 'start' ? 4 : 0), HEADY - 8, it.at >= m.end ? it.v + ': all done' : it.v, 'tm-lab', it.side || 'middle');
      }
    });
    var defs = el('defs', {}); var mk = el('marker', {id:'tm-arrow', viewBox:'0 0 10 10', refX:8, refY:5, markerWidth:6, markerHeight:6, orient:'auto-start-reverse'}, defs);
    el('path', {d:'M0 0 L10 5 L0 10 z', 'class':'tm-ver'}, mk);
    if (t < m.end) el('line', {x1:sx(t), y1:HEADY - 10, x2:sx(t), y2:H - 8, 'class':'tm-cursor'});
    // Narration.
    var k = -1; m.say.forEach(function(s, i){ if (t >= s[0]) k = i; });
    if (k !== saidIdx) { saidIdx = k; say.innerHTML = k < 0 ? '' : m.say[k][1].replace('{P}', pct(m)); say.classList.remove('tm-flash'); void say.offsetWidth; say.classList.add('tm-flash'); }
  }
  function setMode(i){ cur = i; t = 0; saidIdx = -1; titleEl.textContent = MODES[i].name;
    root.querySelectorAll('[data-mode]').forEach(function(b){ b.classList.toggle('tm-active', +b.dataset.mode === i); }); draw(); }
  var SPEED = 1.6, BASE = 1.25, rate = 1; // time units per second; BASE speeds the whole figure up, rate is the reader's choice
  function fac(){ return BASE * rate; }
  function readMs(i){ var s = i < 0 ? '' : MODES[cur].say[i][1].replace(/<[^>]+>/g, ''); return Math.max(1400, Math.min(4200, 38 * s.length)) / fac(); }
  function frame(now){
    if (!playing) return;
    var dt = Math.min(0.5, (now - last) / 1000); last = now;
    var m = MODES[cur];
    if (now < holdUntil && t < m.end) { requestAnimationFrame(frame); return; }
    if (t < m.end) {
      // Advance, but stop at the next caption and hold it long enough to read.
      var next = m.end; m.say.forEach(function(s){ if (s[0] > t && s[0] < next) next = s[0]; });
      var nt = Math.min(next, t + dt * SPEED * fac());
      t = nt; draw();
      if (t >= m.end) { markDone(cur); holdUntil = now + readMs(saidIdx) + 1200 / fac(); }
      else if (t >= next) { holdUntil = now + readMs(saidIdx); }
    }
    else if (now >= holdUntil) {
      if (playAll && cur < MODES.length - 1) { setMode(cur + 1); holdUntil = now + readMs(saidIdx); }
      else { playing = false; playBtn.innerHTML = '&#8635; Replay all'; return; }
    }
    requestAnimationFrame(frame);
  }
  function start(all, i){ playAll = all; setMode(i); playing = true; last = performance.now(); holdUntil = last + readMs(saidIdx);
    playBtn.innerHTML = all ? '&#10073;&#10073; Pause' : '&#9654; Play all';
    if (reduce) { t = MODES[i].end; draw(); markDone(i); playing = false; return; }
    requestAnimationFrame(frame); }
  var playBtn = root.querySelector('[data-act=play]');
  playBtn.addEventListener('click', function(){
    if (playing && playAll) { playing = false; playBtn.innerHTML = '&#9654; Resume'; return; }
    if (!playing && playAll && t > 0 && !(cur === MODES.length - 1 && t >= MODES[cur].end)) { playing = true; last = performance.now(); playBtn.innerHTML = '&#10073;&#10073; Pause'; requestAnimationFrame(frame); return; }
    start(true, 0);
  });
  root.querySelectorAll('[data-mode]').forEach(function(b){ b.addEventListener('click', function(){ start(false, +b.dataset.mode); }); });
  root.querySelectorAll('[data-speed]').forEach(function(b){ b.addEventListener('click', function(){
    var old = fac(); rate = +b.dataset.speed; var now = performance.now();
    if (holdUntil > now) holdUntil = now + (holdUntil - now) * old / fac();
    root.querySelectorAll('[data-speed]').forEach(function(o){ o.classList.toggle('tm-active', o === b); o.setAttribute('aria-pressed', o === b); });
  }); });
  setMode(0);
  if (reduce) { MODES.forEach(function(_, i){ markDone(i); }); setMode(3); t = MODES[3].end; draw(); return; }
  // Start playing the first time the figure scrolls into view.
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function(es){ es.forEach(function(e){ if (e.isIntersecting) { io.disconnect(); if (!playing && t === 0) start(true, 0); } }); }, {threshold:0.35});
    io.observe(root);
  } else { start(true, 0); }
})();
