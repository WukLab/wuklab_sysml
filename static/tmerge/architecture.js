(function(){
  var root = document.getElementById('tmerge-arch');
  if (!root || root.dataset.ready) return; root.dataset.ready = '1';
  var NS = 'http://www.w3.org/2000/svg';
  var svg = root.querySelector('svg'), say = root.querySelector('.ta-say'), stepEl = root.querySelector('.ta-step');
  var playBtn = root.querySelector('[data-act=play]');
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Layout follows Figure 3 of the paper.
  var BOX = {
    person: {x:16, y:16, w:150, h:56, cls:'ta-plain', t:['Person']},
    harn:   {x:230, y:16, w:240, h:56, cls:'ta-plain', t:['Agent harnesses', '(unmodified)']},
    prov:   {x:590, y:16, w:154, h:56, cls:'ta-prov', t:['Model provider']},
    auth:   {x:16, y:140, w:170, h:72, cls:'ta-auth', t:['Publication authority', 'validated replay'], bold:1},
    tool:   {x:250, y:140, w:200, h:72, cls:'ta-teal', t:['Tool server (MCP)', 'records tool calls']},
    gw:     {x:550, y:140, w:194, h:72, cls:'ta-teal', t:['Model gateway', 'reuses replies']},
    head:   {x:16, y:360, w:200, h:112, cls:'ta-headbox'}
  };
  var FORK = {A:{x:270, y:366}, B:{x:440, y:366}}, FW = 150, FH = 50, FORK0 = {x:41, y:391};

  // Paths that calls travel along.
  function bez(p0, c, p1, n){ var o = []; for (var i = 0; i <= n; i++){ var u = i / n;
    o.push([(1-u)*(1-u)*p0[0] + 2*u*(1-u)*c[0] + u*u*p1[0], (1-u)*(1-u)*p0[1] + 2*u*(1-u)*c[1] + u*u*p1[1]]); } return o; }
  var CURVE = bez([150,212], [365,270], [600,212], 16);
  var P = {
    mA: [[470,36],[514,36],[514,170],[560,170],[662,150],[662,72]],
    mB: [[470,52],[524,52],[524,184],[560,184],[672,160],[672,72]],
    tA: [[342,72],[342,140],[330,212],[330,366]],
    tB: [[358,72],[358,140],[440,212],[440,320],[515,366]],
    trA: [[250,170],[186,170]], trB: [[250,182],[186,182]],
    rTool: [[101,212],[101,360]],
    rModel: CURVE.slice(0, -1).concat([[600,212]]),
    rFresh: CURVE.concat([[667,176],[667,72]]),
    person: [[91,72],[91,140],[101,212],[101,360]]
  };
  function rev(p){ return p.slice().reverse(); }

  // Script of events, in seconds at 1x speed.
  var PK = [], SETS = [], TW = [], HL = [];
  function pkt(who, path, t0, t1, reply){ PK.push({who:who, path:path, t0:t0, t1:t1, reply:!!reply}); }
  function set(t, key, val){ SETS.push({t:t, key:key, val:val}); }
  function tw(key, t0, t1, v0, v1){ TW.push({key:key, t0:t0, t1:t1, v0:v0, v1:v1}); }
  function hl(box, t0, t1){ HL.push({box:box, t0:t0, t1:t1}); }
  function model(who, t, chip){ var p = P['m' + who]; pkt(who, p, t, t + 0.5); pkt(who, rev(p), t + 0.6, t + 1.1, true);
    set(t + 0.75, 'chip:' + chip, 'rec'); return t + 1.1; }
  function tool(who, t, chip, note){ pkt(who, P['t' + who], t, t + 0.8); set(t + 0.3, 'chip:' + chip, 'rec');
    if (note) set(t + 0.8, 'fork' + who + 'note', note); return t + 0.8; }

  var S = [0, 2.2, 6.0, 9.4, 11.8, 15.8, 20.6, 22.6], END = 24.6;
  // 1. Fork.
  hl('head', 0, 1.8); tw('forkA', 0.4, 1.4, 0, 1); tw('forkB', 0.7, 1.7, 0, 1);
  // 2. Draft and record, both branches at once.
  hl('tool', 2.2, 9.1); hl('gw', 2.2, 9.1);
  var a = model('A', 2.4, 'a1'); a = tool('A', a + 0.1, 'wx', 'wrote x = 1'); model('A', a + 0.1, 'a2');
  var b = model('B', 2.6, 'm1'); b = tool('B', b + 0.1, 'ls'); b = model('B', b + 0.1, 'm2');
  b = tool('B', b + 0.1, 'rx', 'read x = 0'); b = model('B', b + 0.1, 'm3'); model('B', b + 0.1, 'm4');
  // 3. A finishes first and is promoted.
  pkt('A', P.trA, 6.2, 6.8); hl('auth', 6.4, 8.0); set(6.8, 'rowA', 'sent');
  tw('forkA', 7.0, 7.8, 1, 2); set(7.8, 'ver', 1); set(7.8, 'headx', 'x = 1'); hl('head', 7.8, 8.6);
  // 4. B finishes: stale.
  pkt('B', P.trB, 9.6, 10.2); hl('auth', 9.8, 11.4); set(10.2, 'rowB', 'sent'); set(10.3, 'forkBstale', 1); tw('forkBfade', 10.9, 11.5, 0, 1);
  // 5. Validated replay: m1 and m2 reused.
  hl('auth', 11.8, 20.4); hl('head', 11.8, 20.4);
  pkt('B', P.rModel, 12.0, 12.7); hl('gw', 12.5, 13.4); set(12.7, 'chip:m1', 'ok'); pkt('B', rev(P.rModel), 12.8, 13.4, true);
  pkt('B', P.rTool, 13.5, 14.0); set(14.0, 'chip:ls', 'ok');
  pkt('B', P.rModel, 14.1, 14.8); hl('gw', 14.6, 15.5); set(14.8, 'chip:m2', 'ok'); pkt('B', rev(P.rModel), 14.9, 15.5, true);
  // 6. The read of x changed: call the model again.
  pkt('B', P.rTool, 16.0, 16.5); set(16.5, 'chip:rx', 'chg');
  pkt('B', P.rFresh, 16.7, 17.5); hl('prov', 17.2, 17.8); set(17.6, 'chip:m3', 'fresh'); pkt('B', rev(P.rFresh), 17.6, 18.4, true);
  pkt('B', P.rFresh, 18.5, 19.3); hl('prov', 19.0, 19.6); set(19.4, 'chip:m4', 'fresh'); pkt('B', rev(P.rFresh), 19.4, 20.2, true);
  // 7. B publishes.
  hl('head', 20.6, 21.6); set(20.9, 'ver', 2); set(20.9, 'headx', 'x = 1, B’s result');
  // 8. A person's edit.
  pkt('P', P.person, 22.8, 24.0); hl('auth', 23.0, 23.6); hl('head', 23.8, 24.6); set(24.0, 'ver', 3); set(24.0, 'headx', 'x = 1, B’s result, edit');
  SETS.sort(function(p, q){ return p.t - q.t; });

  var SAY = [
    '<b>① Fork.</b> TClone forks the live workspace, the <b>head</b> H₀, once for each branch, with its running applications and memory.',
    '<b>② Draft and record.</b> Each unmodified harness works on its own fork. Its tool calls go through TMerge’s tool server, and its model calls go through the gateway to the provider. Both record every call.',
    '<b>③ A finishes first.</b> Its trace goes to the publication authority. A was built on the current head, so its fork is promoted: the head becomes H₁, with <i>x</i> = 1.',
    '<b>③ B finishes.</b> B was built on H₀ and read <i>x</i> = 0, but the head is now H₁. B’s draft is <b>stale</b>, so the authority replays it rather than rerunning it from scratch.',
    '<b>④ Validated replay.</b> The authority re-runs B’s tool calls on the head and sends each rebuilt model request to the gateway. m₁ and m₂ match the recording, so the gateway returns the <b>recorded replies</b> without calling the model.',
    'Now <i>read x</i> returns 1 instead of 0, so the next request differs. From here on, the gateway <b>calls the model again</b>: m₃′ and m₄′.',
    'B publishes H₂: the same result as running A and then B one at a time, without redoing B’s first two model calls.',
    'A <b>person</b> works in the same live workspace. Their edits commit through the same authority, like a branch’s publication, so agents that read what they changed are replayed.'
  ];
  var BADGE_OF_STEP = [1, 2, 3, 3, 4, 4, 4, 0];

  function get(key, t, dflt){ var v = dflt; for (var i = 0; i < SETS.length && SETS[i].t <= t; i++) if (SETS[i].key === key) v = SETS[i].val; return v; }
  function since(key, t){ var at = -1; for (var i = 0; i < SETS.length && SETS[i].t <= t; i++) if (SETS[i].key === key) at = SETS[i].t; return at < 0 ? 1e9 : t - at; }
  function tv(key, t){ var v = 0; TW.forEach(function(w){ if (w.key !== key || t < w.t0) return;
    v = t >= w.t1 ? w.v1 : w.v0 + (w.v1 - w.v0) * ease((t - w.t0) / (w.t1 - w.t0)); }); return v; }
  function lit(box, t){ return HL.some(function(h){ return h.box === box && t >= h.t0 && t <= h.t1; }); }
  function ease(u){ return u < 0.5 ? 2*u*u : 1 - Math.pow(-2*u + 2, 2) / 2; }
  function along(path, u){ var L = [0], i; for (i = 1; i < path.length; i++) L.push(L[i-1] + Math.hypot(path[i][0]-path[i-1][0], path[i][1]-path[i-1][1]));
    var d = ease(Math.max(0, Math.min(1, u))) * L[L.length-1];
    for (i = 1; i < path.length; i++) if (d <= L[i]) { var f = (d - L[i-1]) / ((L[i] - L[i-1]) || 1);
      return [path[i-1][0] + f * (path[i][0]-path[i-1][0]), path[i-1][1] + f * (path[i][1]-path[i-1][1])]; }
    return path[path.length-1]; }

  function el(name, attrs, parent){ var e = document.createElementNS(NS, name); for (var k in attrs) e.setAttribute(k, attrs[k]); (parent || svg).appendChild(e); return e; }
  function txt(x, y, s, cls, anchor, parent){ var e = el('text', {x:x, y:y, 'class':cls || '', 'text-anchor':anchor || 'middle'}, parent); e.textContent = s; return e; }
  function line(pts, cls, arrow){ var e = el('polyline', {points:pts.map(function(p){ return p.join(','); }).join(' '), 'class':'ta-line ' + (cls || '')});
    if (arrow) e.setAttribute('marker-end', 'url(#ta-arrow)'); if (arrow === 2) e.setAttribute('marker-start', 'url(#ta-arrow)'); return e; }
  function badge(n, x, y, on){ el('circle', {cx:x, cy:y, r:11, 'class':'ta-badge' + (on ? ' ta-on' : '')}); txt(x, y + 5, String(n), 'ta-badgetxt'); }

  var CHIPS = {A:[['a1','a₁','m',28],['wx','write x','t',52],['a2','a₂','m',28]],
               B:[['m1','m₁','m',28],['ls','ls','t',24],['m2','m₂','m',28],['rx','read x','t',50],['m3','m₃','m',30],['m4','m₄','m',30]]};
  var SUB = ['₀','₁','₂','₃'];

  var t = 0, k = 0;
  function draw(){
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    var defs = el('defs', {}), mk = el('marker', {id:'ta-arrow', viewBox:'0 0 10 10', refX:9, refY:5, markerWidth:7, markerHeight:7, orient:'auto-start-reverse'}, defs);
    el('path', {d:'M0 0 L10 5 L0 10 z', 'class':'ta-arrowhead'}, mk);
    // Bands.
    el('rect', {x:6, y:112, width:748, height:188, rx:8, 'class':'ta-band-tm'}); txt(744, 133, 'TMerge', 'ta-bandlab ta-tm', 'end');
    el('rect', {x:6, y:326, width:748, height:166, rx:8, 'class':'ta-band-tc'}); txt(744, 349, 'TClone', 'ta-bandlab ta-tc', 'end');
    // Static connections.
    line([[91,72],[91,140]], '', 1); txt(99, 101, 'edits', 'ta-lab', 'start');
    line([[350,72],[350,140]], '', 1); txt(342, 101, 'tool calls', 'ta-lab', 'end');
    line([[470,44],[519,44],[519,176],[550,176]], '', 1); txt(528, 101, 'model calls', 'ta-lab', 'start');
    line([[667,72],[667,140]], '', 2);
    line([[250,176],[186,176]], '', 1); txt(218, 201, 'trace', 'ta-lab');
    el('path', {d:'M150 212 Q365 270 600 212', 'class':'ta-line', 'marker-end':'url(#ta-arrow)', 'marker-start':'url(#ta-arrow)'});
    txt(230, 254, 'replayed requests', 'ta-lab');
    line([[101,212],[101,360]], '', 1); txt(93, 250, 'replay,', 'ta-lab', 'end'); txt(93, 266, 'publish', 'ta-lab', 'end');
    line([[330,212],[330,366]], '', 1); line([[440,212],[440,320],[515,366]], '', 1); txt(322, 318, 'runs on its own fork', 'ta-lab', 'end');
    line([[216,384],[270,384]], 'ta-dash', 1); txt(243, 377, 'fork', 'ta-lab');
    line([[270,404],[216,404]], 'ta-dash', 1); txt(243, 421, 'promote', 'ta-lab');
    // Boxes.
    Object.keys(BOX).forEach(function(id){ var b = BOX[id];
      var r = el('rect', {x:b.x, y:b.y, width:b.w, height:b.h, rx:3, 'class':'ta-box ' + b.cls + (lit(id, t) ? ' ta-lit' : '')});
      if (id === 'head') { var v = get('ver', t, 0); if (since('ver', t) < 0.9) r.setAttribute('class', r.getAttribute('class') + ' ta-flash');
        txt(b.x + b.w/2, b.y + 30, 'Head H' + SUB[v], 'ta-big');
        txt(b.x + b.w/2, b.y + 54, 'Calc, Writer,', ''); txt(b.x + b.w/2, b.y + 74, 'browser, shell', '');
        txt(b.x + b.w/2, b.y + 98, get('headx', t, 'x = 0'), 'ta-lab ta-muted'); return; }
      var cy = b.y + b.h/2 + 5 - (b.t.length - 1) * 10;
      b.t.forEach(function(s, i){ txt(b.x + b.w/2, cy + i * 21, s, i === 1 && b.bold ? 'ta-strong' : ''); });
    });
    // Harness branch markers.
    [['A',250],['B',450]].forEach(function(p){ el('circle', {cx:p[1], cy:44, r:10, 'class':'ta-dot ta-' + p[0]}); txt(p[1], 48.5, p[0], 'ta-dottxt'); });
    // Forks.
    ['A','B'].forEach(function(w){
      var v = tv('fork' + w, t); if (v <= 0) return;
      var f = FORK[w], x, y, op;
      if (v <= 1) { x = FORK0.x + (f.x - FORK0.x) * v; y = FORK0.y + (f.y - FORK0.y) * v; op = v; }
      else { x = f.x + (FORK0.x - f.x) * (v - 1); y = f.y + (FORK0.y - f.y) * (v - 1); op = 2 - v; }
      if (w === 'B') op *= 1 - tv('forkBfade', t);
      if (op <= 0.01) return;
      var stale = w === 'B' && get('forkBstale', t, 0);
      var g = el('g', {opacity:op.toFixed(3)});
      el('rect', {x:x, y:y, width:FW, height:FH, rx:3, 'class':'ta-fork ta-fork' + w + (stale ? ' ta-stalefork' : '')}, g);
      txt(x + FW/2, y + 21, 'Fork ' + w + (stale ? ': stale' : ''), stale ? 'ta-red' : '', 'middle', g);
      var note = get('fork' + w + 'note', t, ''); if (note) txt(x + FW/2, y + 40, note, 'ta-lab ta-muted', 'middle', g);
    });
    // Recorded traces.
    txt(744, 246, 'recorded traces', 'ta-lab ta-muted', 'end');
    [['A',262],['B',284]].forEach(function(r){
      el('circle', {cx:486, cy:r[1], r:7, 'class':'ta-dot ta-' + r[0]}); txt(486, r[1] + 3.5, r[0], 'ta-dottxt ta-small');
      var x = 500;
      CHIPS[r[0]].forEach(function(c){ var st = get('chip:' + c[0], t, ''); var w = c[3];
        if (st) { var cls = 'ta-chip ta-chip-' + c[2] + ' ta-st-' + st;
          el('rect', {x:x, y:r[1] - 8, width:w, height:16, rx:3, 'class':cls});
          txt(x + w/2, r[1] + 4, st === 'fresh' ? c[1] + '′' : c[1], 'ta-chiptxt ta-st-' + st); }
        x += w + 4; });
    });
    // Step badges.
    var on = BADGE_OF_STEP[k];
    badge(1, 243, 352, on === 1); badge(2, 370, 100, on === 2); badge(3, 218, 152, on === 3); badge(4, 122, 300, on === 4);
    // Calls in flight.
    PK.forEach(function(p){ if (t < p.t0 || t > p.t1) return; var q = along(p.path, (t - p.t0) / (p.t1 - p.t0));
      if (p.reply) { el('circle', {cx:q[0], cy:q[1], r:6, 'class':'ta-pk ta-reply ta-r' + p.who}); return; }
      el('circle', {cx:q[0], cy:q[1], r:9, 'class':'ta-pk ta-' + p.who}); txt(q[0], q[1] + 4, p.who === 'P' ? '' : p.who, 'ta-dottxt ta-small'); });
  }

  // Playback.
  var BASE = 1, rate = 1, playing = false, auto = true, last = 0, holdUntil = 0, shownAt = 0;
  function fac(){ return BASE * rate; }
  function readMs(i){ var s = SAY[i].replace(/<[^>]+>/g, ''); return Math.max(1800, Math.min(7000, 42 * s.length)) / fac(); }
  function limit(i){ return i + 1 < S.length ? S[i + 1] : END; }
  function setStep(i){ k = i; t = reduce ? limit(i) - 1e-3 : S[i]; shownAt = performance.now();
    say.innerHTML = SAY[i]; say.classList.remove('ta-flashtxt'); void say.offsetWidth; say.classList.add('ta-flashtxt');
    stepEl.textContent = 'Step ' + (i + 1) + ' of ' + S.length; draw(); }
  function label(){ playBtn.innerHTML = playing && auto ? '&#10073;&#10073; Pause' : (k === S.length - 1 && t >= END ? '&#8635; Replay' : '&#9654; Play'); }
  function frame(now){
    if (!playing) return;
    var dt = Math.min(0.5, (now - last) / 1000); last = now;
    if (now < holdUntil) { requestAnimationFrame(frame); return; }
    var lim = limit(k);
    if (t < lim) {
      t = Math.min(lim, t + dt * fac()); draw();
      if (t >= lim) holdUntil = Math.max(shownAt + readMs(k), now + 300 / fac());
    } else if (k + 1 >= S.length || !auto) { playing = false; label(); return; }
    else setStep(k + 1);
    requestAnimationFrame(frame);
  }
  function play(fromStep, all){ auto = all; setStep(fromStep); if (reduce) { playing = false; label(); return; }
    playing = true; last = performance.now(); holdUntil = 0; label(); requestAnimationFrame(frame); }
  playBtn.addEventListener('click', function(){
    if (playing && auto) { playing = false; label(); return; }
    if (k === S.length - 1 && t >= END) { play(0, true); return; }
    if (reduce) { play(Math.min(k + 1, S.length - 1), false); return; }
    auto = true; playing = true; last = performance.now(); label(); requestAnimationFrame(frame);
  });
  root.querySelector('[data-act=next]').addEventListener('click', function(){ if (k + 1 < S.length) play(k + 1, false); });
  root.querySelector('[data-act=prev]').addEventListener('click', function(){ play(t > S[k] + 0.4 && !reduce ? k : Math.max(0, k - 1), false); });
  root.querySelectorAll('[data-speed]').forEach(function(b){ b.addEventListener('click', function(){
    var old = fac(); rate = +b.dataset.speed; var now = performance.now();
    if (holdUntil > now) holdUntil = now + (holdUntil - now) * old / fac();
    root.querySelectorAll('[data-speed]').forEach(function(o){ o.classList.toggle('ta-active', o === b); o.setAttribute('aria-pressed', o === b); });
  }); });

  if (reduce) { k = S.length - 1; setStep(k); t = END; draw(); label(); return; }
  setStep(0); label();
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function(es){ es.forEach(function(e){ if (e.isIntersecting) { io.disconnect(); if (!playing && k === 0 && t === 0) play(0, true); } }); }, {threshold:0.35});
    io.observe(root);
  } else { play(0, true); }
})();
