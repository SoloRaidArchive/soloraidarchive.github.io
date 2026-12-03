/* Falling season particles (leaves, snowflakes, petals, sparkles) in the empty margins beside a page's
   content. Each particle falls at its own speed with its own sway and spin. The shape comes from
   assets/seasons.css (--season-shape), so the light/dark switch and the "Default theme" button
   (which removes data-season) need nothing from here.
   The margins are measured from the page itself: everything that isn't fixed and isn't a full-width
   wrapper counts as content, so particles never cross a card, a heading or a table. A side narrower
   than MIN_GUTTER gets none. When neither side is wide enough (smaller desktop windows), particles
   fall across the whole window instead, behind the content (the layer sits under the page), so they
   show between and around the cards. Phones (narrower than MIN_WINDOW) get none. */
(function(){
  if(!document.documentElement) return;
  var MIN_GUTTER = 56, PAD = 24, PER_PX = 1 / 11.5, MAX_PER_SIDE = 16;
  var MIN_WINDOW = 700, BEHIND_PER_PX = 1 / 48, MAX_BEHIND = 26;
  var SPIN = { winter: 25, spring: 70, summer: 30, fall: 80 };
  var layer = null, lastKey = "";

  function rnd(a, z){ return a + Math.random() * (z - a); }

  // Left and right edge of the content, in viewport pixels.
  function contentEdges(){
    var vw = document.documentElement.clientWidth, L = vw, R = 0;
    function take(l, r){ if(r <= 0 || l >= vw) return; if(l < L) L = l; if(r > R) R = r; }
    function text(el){
      for(var n = el.firstChild; n; n = n.nextSibling){
        if(n.nodeType === 3 && n.textContent.trim()){
          var rg = document.createRange(); rg.selectNodeContents(n); var b = rg.getBoundingClientRect();
          if(b.width) take(b.left, b.right);
        }
      }
    }
    function walk(el, depth){
      for(var c = el.firstElementChild; c; c = c.nextElementSibling){
        if(c === layer || /^(SCRIPT|STYLE|LINK|TEMPLATE|NOSCRIPT)$/.test(c.tagName)) continue;
        var cs = getComputedStyle(c);
        if(cs.display === "none" || cs.visibility === "hidden" || cs.position === "fixed") continue;
        var r = c.getBoundingClientRect();
        if(r.width < 1 || r.height < 1){ if(cs.display === "contents") walk(c, depth + 1); continue; }
        if(r.right <= 0 || r.left >= vw) continue;   // parked off screen (closed panels)
        // the round buttons in the top corners (menu, settings): particles just pass behind them
        if(r.top + window.scrollY < 90 && r.width <= 120 && r.height <= 90 && (r.left < 120 || r.right > vw - 120)) continue;
        if(r.width >= vw - 40 && depth < 8){ text(c); walk(c, depth + 1); continue; }   // full-width wrapper: look inside
        take(r.left, r.right);
      }
    }
    if(document.body) walk(document.body, 0);
    if(L >= R) return null;
    return { vw: vw, left: L, right: R };
  }

  function build(){
    var e = contentEdges(); if(!e) return;
    var gl = Math.floor(e.left - PAD), gr = Math.floor(e.vw - e.right - PAD);
    var key = e.vw + ":" + gl + ":" + gr;
    if(key === lastKey) return;
    lastKey = key;
    var season = document.documentElement.getAttribute("data-season") || "fall";
    var spin = SPIN[season] || 40, html = "";
    var sides = [["l", gl, 0], ["r", gr, e.vw - gr]];
    // no room beside the content: the whole window, behind it (not on phones)
    if(gl < MIN_GUTTER && gr < MIN_GUTTER) sides = e.vw >= MIN_WINDOW ? [["all", e.vw, 0, MAX_BEHIND, BEHIND_PER_PX]] : [];
    sides.forEach(function(side){
      var w = side[1]; if(w < MIN_GUTTER) return;
      var n = Math.min(side[3] || MAX_PER_SIDE, Math.max(3, Math.round(w * (side[4] || PER_PX))));
      for(var i = 0; i < n; i++){
        var size = rnd(11, 22), amp = rnd(6, 16);
        var room = w - size - 2 * amp - 8;                       // keep the sway inside the margin
        var x = side[2] + amp + 4 + Math.max(0, room) * Math.min(1, (i + rnd(0.1, 0.9)) / n);
        var d = rnd(22, 42), s = rnd(2.8, 5.5), r0 = rnd(-spin, spin);
        html += '<span class="pf" style="left:' + x.toFixed(0) + 'px;width:' + size.toFixed(1) + 'px;height:' + size.toFixed(1)
          + 'px;opacity:' + rnd(0.65, 1).toFixed(2) + ';--d:' + d.toFixed(1) + 's;--delay:-' + rnd(0, d).toFixed(1)
          + 's;--y0:' + rnd(0, 100).toFixed(0) + 'vh;--s:' + s.toFixed(1) + 's;--sdelay:-' + rnd(0, s).toFixed(1)
          + 's;--amp:' + amp.toFixed(0) + 'px;--r0:' + r0.toFixed(0) + 'deg;--r1:' + (r0 + rnd(-spin, spin)).toFixed(0) + 'deg"><i></i></span>';
      }
    });
    if(!layer){
      layer = document.createElement("div");
      layer.className = "pf-layer"; layer.setAttribute("aria-hidden", "true");
      document.body.insertBefore(layer, document.body.firstChild);
    }
    layer.innerHTML = html;
  }

  function start(){
    build();
    // lists that load after the page (raids, tables) can widen the content - look again a little later
    setTimeout(build, 1500); setTimeout(build, 5000);
    var t; window.addEventListener("resize", function(){ clearTimeout(t); t = setTimeout(build, 250); });
  }
  if(document.readyState === "complete") start();
  else window.addEventListener("load", start);
})();

/* Christmas (December, with the seasonal theme on): a strand of lights along the top of the page and
   Christmas trees standing at the bottom of the side margins. ?holiday=christmas previews it in any
   month. The "Default theme" button hides both (assets/seasons.css), like the falling snow.
   The strand scrolls away with the page; the trees stay put at the bottom of the window, behind the
   content, and only where a margin is wide enough for one (none on phones or narrow windows). */
(function(){
  var root = document.documentElement; if(!root) return;
  var month = 0;
  try{ month = +new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", month: "numeric" }).format(new Date()); }catch(e){}
  if(!(month === 12 || /[?&]holiday=christmas\b/.test(location.search))) return;
  root.setAttribute("data-holiday", "christmas");

  var COLORS = ["#ff4646", "#ffc83d", "#2fd16f", "#3aa0ff", "#ff8a3d", "#ff5fb4"];
  var MIN_TREE_GUTTER = 104, PAD = 24;
  var lights = null, trees = null, lastW = 0, lastKey = "";

  // ---- the strand: a wire hanging in swags, a bulb at each quarter of a swag ----
  function buildLights(){
    var vw = root.clientWidth; if(vw === lastW) return; lastW = vw;
    var n = Math.max(3, Math.round(vw / (vw < 700 ? 95 : 140))), sw = vw / n, sag = vw < 700 ? 5 : 6, top = 1;
    var path = "M0 " + top, bulbs = "", k = 0;
    for(var i = 0; i < n; i++){
      var x0 = i * sw;
      path += " Q" + (x0 + sw / 2).toFixed(1) + " " + (top + 2 * sag) + " " + (x0 + sw).toFixed(1) + " " + top;
      [0.2, 0.5, 0.8].forEach(function(t){
        var x = x0 + sw * t, y = top + 4 * sag * t * (1 - t);          // on the curve
        var slope = 4 * sag * (1 - 2 * t) / sw, ang = Math.atan(slope) * 180 / Math.PI;
        var c = COLORS[k++ % COLORS.length];
        bulbs += '<span class="xl-bulb" style="left:' + x.toFixed(1) + 'px;top:' + y.toFixed(1) + 'px;--c:' + c
          + ';--rot:' + ang.toFixed(0) + 'deg;--tw:' + (1.6 + Math.random() * 2.2).toFixed(2) + 's;--twd:-' + (Math.random() * 4).toFixed(2) + 's"></span>';
      });
    }
    if(!lights){
      lights = document.createElement("div");
      lights.className = "xmas-lights"; lights.setAttribute("aria-hidden", "true");
      document.body.appendChild(lights);
    }
    lights.innerHTML = '<svg width="' + vw + '" height="' + (top + 2 * sag + 4) + '" viewBox="0 0 ' + vw + ' ' + (top + 2 * sag + 4)
      + '"><path d="' + path + '" fill="none" stroke="var(--xl-wire)" stroke-width="1.6"/></svg>' + bulbs;
  }

  // ---- a tree: tiers of pine with a gold garland, ornaments that twinkle, a star, snow at the foot ----
  var uid = 0;
  function tree(w, presents, flip){
    var id = "xt" + (uid++), h = w * 1.32;
    var orn = [[50,40,"#ff4646"],[38,55,"#ffc83d"],[62,52,"#3aa0ff"],[30,78,"#ff5fb4"],[52,72,"#ffc83d"],[70,80,"#ff4646"],
               [24,101,"#3aa0ff"],[44,96,"#ff4646"],[62,101,"#2fd16f"],[78,99,"#ffc83d"],[36,84,"#ffffff"],[58,88,"#ffffff"]];
    var s = '<svg class="xt" width="' + w.toFixed(0) + '" height="' + h.toFixed(0) + '" viewBox="0 0 100 132"' + (flip ? ' style="transform:scaleX(-1)"' : '') + '>'
      + '<defs><linearGradient id="' + id + 'g" x1="0" x2="1"><stop offset="0" stop-color="var(--xt-g1)"/><stop offset="1" stop-color="var(--xt-g2)"/></linearGradient>'
      + '<filter id="' + id + 'f" x="-1" y="-1" width="3" height="3"><feGaussianBlur stdDeviation="2.2"/></filter></defs>'
      + '<ellipse cx="50" cy="127" rx="48" ry="5" fill="var(--xt-snow)"/>'
      + '<rect x="45" y="108" width="10" height="16" rx="1.5" fill="var(--xt-trunk)"/>'
      // tiers, bottom first, each a little scalloped at the hem
      + '<path d="M50 52 L88 110 Q78 106 69 110 Q59 106 50 110 Q41 106 31 110 Q22 106 12 110 Z" fill="url(#' + id + 'g)"/>'
      + '<path d="M50 32 L78 84 Q70 80 63 84 Q56 80 50 84 Q44 80 37 84 Q30 80 22 84 Z" fill="url(#' + id + 'g)"/>'
      + '<path d="M50 14 L68 58 Q62 55 56 58 Q50 55 44 58 Q38 55 32 58 Z" fill="url(#' + id + 'g)"/>'
      // snow on the hems
      + '<path d="M12 110 Q22 106 31 110 Q41 106 50 110 Q59 106 69 110 Q78 106 88 110" fill="none" stroke="var(--xt-snow)" stroke-width="2.4" stroke-linecap="round" opacity=".85"/>'
      + '<path d="M22 84 Q30 80 37 84 Q44 80 50 84 Q56 80 63 84 Q70 80 78 84" fill="none" stroke="var(--xt-snow)" stroke-width="2.2" stroke-linecap="round" opacity=".85"/>'
      // garland
      + '<path d="M36 48 Q50 56 63 46 M28 70 Q48 80 72 66 M20 94 Q48 106 82 90" fill="none" stroke="#e8b931" stroke-width="1.6" stroke-dasharray="2.4 1.8" stroke-linecap="round"/>';
    orn.forEach(function(o, i){
      s += '<circle class="xt-orn" cx="' + o[0] + '" cy="' + o[1] + '" r="' + (o[2] === "#ffffff" ? 1.8 : 3.1) + '" fill="' + o[2]
        + '" style="--tw:' + (1.8 + Math.random() * 2.4).toFixed(2) + 's;--twd:-' + (Math.random() * 4).toFixed(2) + 's"/>';
    });
    // the star, with a soft glow behind it
    var star = "M50 1 L53.3 9.2 L62 9.6 L55.2 15 L57.6 23.5 L50 18.6 L42.4 23.5 L44.8 15 L38 9.6 L46.7 9.2 Z";
    s += '<path class="xt-glow" d="' + star + '" fill="#ffd54a" filter="url(#' + id + 'f)"/><path d="' + star + '" fill="#ffd54a" stroke="#e0a800" stroke-width=".8"/>';
    if(presents){
      s += '<rect x="66" y="114" width="16" height="12" rx="1.2" fill="#e0453a"/><rect x="72.5" y="114" width="3" height="12" fill="#ffd54a"/><rect x="66" y="118.5" width="16" height="3" fill="#ffd54a"/>'
        + '<path d="M74 114 q-5 -6 -6 -1 q2 2 6 1 q4 1 6 -1 q-1 -5 -6 1" fill="none" stroke="#ffd54a" stroke-width="1.3"/>'
        + '<rect x="17" y="117" width="13" height="9" rx="1.2" fill="#2f86d6"/><rect x="22" y="117" width="3" height="9" fill="#ffffff"/>'
        + '<rect x="83" y="119" width="11" height="7" rx="1" fill="#2fb36a"/><rect x="87.2" y="119" width="2.6" height="7" fill="#ff4646"/>';
    }
    return s + '</svg>';
  }

  function buildTrees(){
    // the margins, measured the same way as the falling snow (assets/seasons.js above): the room
    // between the window's edge and the nearest content
    var vw = root.clientWidth, L = vw, R = 0;
    function take(l, r){ if(r <= 0 || l >= vw) return; if(l < L) L = l; if(r > R) R = r; }
    // Only what can be seen counts: text, images and controls, and boxes with a background, border or
    // shadow. A see-through wrapper (a nav row, a page column) or a full-width bar (a header) counts
    // by what's inside it.
    function shows(cs){
      return (cs.backgroundColor !== "rgba(0, 0, 0, 0)" && cs.backgroundColor !== "transparent") || cs.backgroundImage !== "none"
        || parseFloat(cs.borderLeftWidth) > 0 || parseFloat(cs.borderRightWidth) > 0 || parseFloat(cs.borderTopWidth) > 0 || cs.boxShadow !== "none";
    }
    (function walk(el, depth){
      for(var n = el.firstChild; n; n = n.nextSibling){
        if(n.nodeType === 3){
          if(!n.textContent.trim()) continue;
          var rg = document.createRange(); rg.selectNodeContents(n); var tb = rg.getBoundingClientRect();
          if(tb.width) take(tb.left, tb.right);
          continue;
        }
        if(n.nodeType !== 1) continue;
        var c = n;
        if(c === lights || c === trees || /^(SCRIPT|STYLE|LINK|TEMPLATE|NOSCRIPT)$/.test(c.tagName) || /\b(pf-layer|xmas-)/.test(c.className || "")) continue;
        var cs = getComputedStyle(c);
        if(cs.display === "none" || cs.visibility === "hidden" || cs.position === "fixed") continue;
        if(cs.display === "contents"){ walk(c, depth + 1); continue; }
        var r = c.getBoundingClientRect();
        if(r.width < 1 || r.height < 1 || r.right <= 0 || r.left >= vw) continue;
        if(r.top + window.scrollY < 90 && r.width <= 120 && r.height <= 90 && (r.left < 120 || r.right > vw - 120)) continue;
        if((!shows(cs) || r.width >= vw - 40) && depth < 14 && c.firstChild && !/^(IMG|SVG|CANVAS|VIDEO|IFRAME|INPUT|SELECT|TEXTAREA|BUTTON|svg)$/.test(c.tagName)){ walk(c, depth + 1); continue; }
        take(r.left, r.right);
      }
    })(document.body, 0);
    var gl = L < R ? Math.floor(L - PAD) : 0, gr = L < R ? Math.floor(vw - R - PAD) : 0;
    var key = vw + ":" + gl + ":" + gr; if(key === lastKey) return; lastKey = key;
    var html = "";
    if(vw >= 700){
      if(gl >= MIN_TREE_GUTTER){
        var w = Math.min(132, gl - 16);
        html += '<div class="xt-spot" style="left:' + Math.max(8, (gl - w) / 2).toFixed(0) + 'px">' + tree(w, true, false) + '</div>';
      }
      if(gr >= MIN_TREE_GUTTER){
        var w2 = Math.min(132, gr - 16), two = gr >= 190, w3 = Math.min(w2 * 0.62, gr - w2 - 20);
        html += '<div class="xt-spot" style="right:' + Math.max(8, (gr - w2 - (two ? w3 - 10 : 0)) / 2).toFixed(0) + 'px">'
          + (two ? '<span class="xt-small">' + tree(w3, false, true) + '</span>' : '') + tree(w2, !two, true) + '</div>';
      }
    }
    if(!trees){
      trees = document.createElement("div");
      trees.className = "xmas-trees"; trees.setAttribute("aria-hidden", "true");
      document.body.insertBefore(trees, document.body.firstChild);
    }
    trees.innerHTML = html;
  }

  function build(){ buildLights(); buildTrees(); }
  function start(){
    build(); setTimeout(build, 1500); setTimeout(build, 5000);
    var t; window.addEventListener("resize", function(){ clearTimeout(t); t = setTimeout(build, 250); });
  }
  if(document.readyState === "complete") start();
  else window.addEventListener("load", start);
})();
