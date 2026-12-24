/* HOLOCAD: Drawing → 3D. AI đọc bản vẽ, Manifold dựng khối, nhập vào dự án như file STL. */
(() => {
const PROMPT = `You are an expert mechanical draughtsman. Read this dimensioned technical drawing (orthographic views, sections, maybe isometric) and reconstruct the single solid part. Return ONLY JSON:
{"error":string|null,"size":{"x":n,"y":n,"z":n},"notes":[string],"ops":[OP]}
Coordinates in mm: X = right in the front view, Y = depth away from the front viewer (bottom of the top view is Y=0), Z = up. Origin = front-left-bottom corner of the bounding box. Check the projection method (first or third angle) and use view alignment to decide positions.
OP is applied in order; "op" is "add", "cut" or "keep" (intersection):
1) {"op","type":"extrude","plane":"XY"|"XZ"|"YZ","from":n,"to":n, "path":[[u,v],...]} or "circle":[u,v,r] instead of path. XY: u=X,v=Y, from/to along Z. XZ: u=X,v=Z along Y. YZ: u=Y,v=Z along X. A path point may be an arc from the previous point: {"to":[u,v],"center":[u,v],"ccw":true|false} (ccw as seen with u right, v up).
2) {"op","type":"cylinder","axis":"x"|"y"|"z","start":[x,y,z],"h":n,"r1":n,"r2":n} (r1 != r2 gives a cone; goes from start toward +axis). Use for holes, counterbores, countersinks.
3) {"op","type":"revolve","axis":"x"|"y"|"z","origin":[x,y,z],"profile":[[radius,height],...]} for turned parts.
Method: identify each view and the projection angle; list every dimension; model feature by feature; verify each solid and dashed line in every view is explained and no dimension is left unused or contradicted. Handle bolt circles and patterns by computing each position.
Rules: use only dimensions written or directly derivable; never guess by measuring pixels. Hidden (dashed) lines indicate holes or slots. Make cuts overshoot open faces by 1 mm. Put fillets and chamfers into 2D profiles when possible. Threads: plain cylinder at nominal size. List every assumption or unsupported feature in notes. If required dimensions are missing or it is not a drawing, set "error" and explain.`;

function build(w, spec) {
  const M = w.Manifold, N = 64;
  const num = v => { if (!Number.isFinite(+v) || Math.abs(+v) > 5000) throw Error('Invalid number in AI result'); return +v; };
  const ccw = p => { let a = 0; p.forEach((q, i) => { const r = p[(i + 1) % p.length]; a += q[0] * r[1] - r[0] * q[1]; }); return a < 0 ? p.reverse() : p; };
  const outline = o => {
    if (o.circle) { const [u, v, r] = o.circle.map(num); return Array.from({ length: N }, (_, i) => [u + r * Math.cos(i / N * 2 * Math.PI), v + r * Math.sin(i / N * 2 * Math.PI)]); }
    const out = [];
    for (const s of o.path) {
      if (Array.isArray(s)) { out.push(s.map(num)); continue; }
      const [cu, cv] = s.center.map(num), [tu, tv] = s.to.map(num), [pu, pv] = out[out.length - 1];
      const r = Math.hypot(pu - cu, pv - cv), a = Math.atan2(pv - cv, pu - cu);
      let d = Math.atan2(tv - cv, tu - cu) - a;
      if (s.ccw && d <= 0) d += 2 * Math.PI;
      if (!s.ccw && d >= 0) d -= 2 * Math.PI;
      const n = Math.max(2, Math.ceil(Math.abs(d) / (2 * Math.PI) * N));
      for (let i = 1; i < n; i++) out.push([cu + r * Math.cos(a + d * i / n), cv + r * Math.sin(a + d * i / n)]);
      out.push([tu, tv]);
    }
    return ccw(out);
  };
  const orient = (s, axis, at) => (axis === 'x' ? s.rotate([0, 90, 0]) : axis === 'y' ? s.rotate([-90, 0, 0]) : s).translate(at.map(num));
  let solid = null;
  for (const o of spec.ops) {
    let s;
    if (o.type === 'extrude') {
      const a = Math.min(num(o.from), num(o.to)), b = Math.max(num(o.from), num(o.to));
      s = M.extrude([outline(o)], b - a);
      s = o.plane === 'XZ' ? s.rotate([90, 0, 0]).translate([0, b, 0]) : o.plane === 'YZ' ? s.rotate([90, 0, 90]).translate([a, 0, 0]) : s.translate([0, 0, a]);
    } else if (o.type === 'cylinder') s = orient(M.cylinder(num(o.h), num(o.r1), num(o.r2 ?? o.r1), N), o.axis, o.start);
    else if (o.type === 'revolve') s = orient(M.revolve([ccw(o.profile.map(p => p.map(num)))], N), o.axis, o.origin);
    else throw Error('Unsupported operation: ' + o.type);
    solid = !solid ? s : o.op === 'cut' ? solid.subtract(s) : o.op === 'keep' ? solid.intersect(s) : solid.add(s);
  }
  if (!solid || solid.isEmpty()) throw Error('The result is empty');
  return solid;
}

function toSTL(solid) {
  const m = solid.getMesh(), n = m.triVerts.length / 3, buf = new ArrayBuffer(84 + n * 50), dv = new DataView(buf);
  dv.setUint32(80, n, true);
  m.triVerts.forEach((vi, i) => {
    const o = 96 + Math.floor(i / 3) * 50 + (i % 3) * 12;
    for (let k = 0; k < 3; k++) dv.setFloat32(o + k * 4, m.vertProperties[vi * m.numProp + k], true);
  });
  return buf;
}

function dxfText(t) {
  const L = t.split(/\r?\n/), out = [];
  let cur = null, on = false;
  for (let i = 0; i + 1 < L.length; i += 2) {
    const c = +L[i], v = L[i + 1].trim();
    if (c === 2 && v === 'ENTITIES') on = true;
    else if (c === 0) { if (cur) out.push(cur.join(' ')); cur = null; if (v === 'ENDSEC') on = false; else if (on) cur = [v]; }
    else if (cur && [1, 6, 8, 10, 20, 11, 21, 13, 23, 14, 24, 40, 42, 50, 51, 70].includes(c)) cur.push(c + '=' + (c > 8 && !isNaN(v) ? +(+v).toFixed(3) : v));
  }
  return out.join('\n');
}

function views(solid) {
  const m = solid.getMesh(), P = i => [0, 1, 2].map(k => m.vertProperties[i * m.numProp + k]), edges = new Map();
  for (let t = 0; t < m.triVerts.length; t += 3) {
    const id = [0, 1, 2].map(k => m.triVerts[t + k]), [a, b, c] = id.map(P), u = b.map((v, k) => v - a[k]), w = c.map((v, k) => v - a[k]);
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n) || 1;
    id.forEach((x, k) => { const y = id[(k + 1) % 3], key = Math.min(x, y) + '_' + Math.max(x, y); (edges.get(key) || edges.set(key, { x, y, n: [] }).get(key)).n.push(n.map(v => v / l)); });
  }
  const sharp = [...edges.values()].filter(e => e.n.length < 2 || e.n[0].reduce((s, v, k) => s + v * e.n[1][k], 0) < .94);
  const bb = solid.boundingBox(), cv = document.createElement('canvas'), g = cv.getContext('2d');
  cv.width = cv.height = 1200; g.fillStyle = '#fff'; g.fillRect(0, 0, 1200, 1200); g.fillStyle = '#000'; g.font = '22px sans-serif';
  const k = 420 / Math.max(...[0, 1, 2].map(i => bb.max[i] - bb.min[i]));
  [['FRONT', p => [p[0], p[2]], 40, 550], ['TOP', p => [p[0], p[1]], 40, 1150], ['RIGHT', p => [p[1], p[2]], 640, 550], ['ISOMETRIC', p => [(p[0] + p[1]) * .75, p[2] * .85 + (p[1] - p[0]) * .43], 640, 1000]].forEach(([name, f, ox, oy]) => {
    g.fillText(name, ox, oy + 35); g.beginPath();
    sharp.forEach(e => [e.x, e.y].forEach((i, j) => { const [u, v] = f(P(i).map((c, a) => c - bb.min[a])); g[j ? 'lineTo' : 'moveTo'](ox + u * k, oy - v * k); }));
    g.stroke();
  });
  return cv.toDataURL('image/png').split(',')[1];
}

if (typeof document === 'undefined') { module.exports = { build, toSTL, dxfText }; return; }

const ws = document.getElementById('workspaceView');
if (!ws) return;
ws.insertAdjacentHTML('beforeend', `<button id="dwOpen" type="button">📐 Technical drawing → 3D</button>`);
document.body.insertAdjacentHTML('beforeend', `<style>
#dwOpen{position:fixed;left:50%;bottom:56px;translate:-50% 0;z-index:30;padding:9px 16px;border:1px solid #00f3ff88;background:#08101ff2;color:#dffcff;font:600 14px Rajdhani,sans-serif;cursor:pointer}
#dw{margin:auto;width:min(460px,94vw);max-height:90vh;padding:20px;border:1px solid #00f3ff66;background:#0a0f1e;color:#e6f1ff;font:14px/1.5 system-ui,sans-serif}
#dw::backdrop{background:#000a}#dw :is(input,select,textarea){width:100%;margin:4px 0 10px;padding:8px;background:#050811;color:inherit;border:1px solid #ffffff33}
#dw button{padding:9px 14px;margin:4px 6px 0 0;border:1px solid #00f3ff88;background:none;color:inherit;cursor:pointer}#dw button:disabled{opacity:.4}#dw a{color:#00f3ff}#dwMsg{white-space:pre-wrap;margin-top:10px}
</style><dialog id="dw"><b>Technical drawing → 3D (AI)</b>
<p>Only for technical drawings with dimensions. For photos or artwork, use the image-to-blocks tool instead. Your image is sent to Google (Gemini) or Anthropic (Claude) using your own key.</p>
API key for the chosen model (<a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">Gemini</a> or <a href="https://platform.claude.com/" target="_blank" rel="noopener">Claude</a>, saved in this browser only)<input id="dwKey" type="password" autocomplete="off">
Model<select id="dwModel"><option>gemini-4-hydrogen</option><option>gemini-3.8-flash</option><option>gemini-3.5-flash-lite</option><option value="claude-sonnet-5-6">claude-sonnet-5-6 (paid)</option><option value="claude-opus-5-6">claude-opus-5-6 (paid, strongest Claude here)</option></select>
Drawing (PNG, JPG, WEBP, PDF, or AutoCAD DXF; save DWG as DXF first)<input id="dwFile" type="file" accept="image/png,image/jpeg,image/webp,application/pdf,.dxf">
Hint or correction (optional)<textarea id="dwHint" rows="2"></textarea>
<label><input id="dwCheck" type="checkbox" checked style="width:auto"> Double-check the result (uses a second request)</label><br><button id="dwRead" type="button">Read drawing</button><button id="dwAdd" type="button" disabled>Add to project</button><button id="dwClose" type="button">Close</button>
<div id="dwMsg" aria-live="polite"></div></dialog>`);
const $ = id => document.getElementById(id), dlg = $('dw'), say = t => { $('dwMsg').textContent = t; };
const get = k => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } };
const set = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
let result;
const slot = () => $('dwModel').value.startsWith('claude') ? 'holocad.claudeKey' : 'holocad.geminiKey';
$('dwModel').onchange = () => { $('dwKey').value = get(slot()); };
$('dwOpen').onclick = () => { if (get('holocad.geminiModel')) $('dwModel').value = get('holocad.geminiModel'); $('dwModel').onchange(); dlg.showModal(); };
$('dwClose').onclick = () => dlg.close();
dlg.addEventListener('keydown', e => e.stopPropagation());
$('dwFile').onchange = () => { result = null; $('dwAdd').disabled = true; say(''); };

async function ask(model, key, parts) {
  const claude = model.startsWith('claude');
  const url = claude ? 'https://api.anthropic.com/v1/messages' : `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  const headers = claude ? { 'Content-Type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' } : { 'Content-Type': 'application/json', 'x-goog-api-key': key };
  const body = claude
    ? { model, max_tokens: 16000, messages: [{ role: 'user', content: parts.map(p => p.text ? { type: 'text', text: p.text } : { type: p.mime === 'application/pdf' ? 'document' : 'image', source: { type: 'base64', media_type: p.mime, data: p.data } }) }] }
    : { contents: [{ parts: parts.map(p => p.text ? p : { inline_data: { mime_type: p.mime, data: p.data } }) }], generationConfig: { responseMimeType: 'application/json' } };
  const r = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(300000) });
  const j = await r.json();
  if (!r.ok) throw Error(r.status === 429 ? 'Quota or rate limit reached. Wait, or pick another model.' : j.error?.message || 'Request failed');
  const text = (claude ? j.content : j.candidates?.[0]?.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join('');
  const spec = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
  if (spec.error) throw Error(spec.error);
  return spec;
}

$('dwRead').onclick = async () => {
  const key = $('dwKey').value.trim(), file = $('dwFile').files[0], model = $('dwModel').value;
  if (!key || !file) return say('Enter your API key and choose a drawing.');
  if (file.size > 12e6) return say('File is too large (max 12 MB).');
  if (/\.dwg$/i.test(file.name)) return say('DWG is not supported. In AutoCAD use Save As → DXF, or export a PDF.');
  set(slot(), key); set('holocad.geminiModel', model);
  $('dwRead').disabled = true; $('dwAdd').disabled = true; result = null;
  say('Reading the drawing… this can take a few minutes.');
  try {
    let source;
    if (/\.dxf$/i.test(file.name)) {
      const t = dxfText(await file.text());
      if (!t) throw Error('No readable entities. Save as ASCII DXF and explode blocks.');
      if (t.length > 200000) throw Error('DXF is too large. Keep only the part views and dimensions.');
      source = { text: 'AutoCAD DXF entities (group code=value; 42 is the measured dimension; 6/8 linetype/layer show hidden and centre lines):\n' + t };
    } else source = { mime: file.type, data: await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result.split(',')[1]); r.onerror = rej; r.readAsDataURL(file); }) };
    const base = [source, { text: `${PROMPT}\nWrite "notes" and "error" in English.\nUser hint: ${$('dwHint').value}` }];
    const w = await (window.manifoldLib ||= import('https://cdn.jsdelivr.net/npm/manifold-3d@3.5.4/manifold.js').then(async m => { const x = await m.default(); x.setup(); return x; }));
    let spec = await ask(model, key, base), solid, checked = '';
    try { solid = build(w, spec); } catch (e) {
      say('Fixing a geometry error…');
      spec = await ask(model, key, [...base, { text: `Your previous JSON failed with "${e.message}". Return corrected JSON.\n${JSON.stringify(spec)}` }]);
      solid = build(w, spec);
    }
    if ($('dwCheck').checked) {
      say('Double-checking the model against the drawing…');
      try {
        const next = await ask(model, key, [...base, { mime: 'image/png', data: views(solid) }, { text: `The last image shows edges (hidden ones drawn solid too) of the model built from your JSON below; its size is ${JSON.stringify(solid.boundingBox())}. Compare every feature and dimension with the original drawing. Return the corrected full JSON, or the same JSON if correct.\n${JSON.stringify(spec)}` }]);
        solid = build(w, next); spec = next; checked = 'Double-checked.\n';
      } catch (e) { checked = `⚠ Double-check failed (${e.message}). Showing the first result.\n`; }
    }
    const b = solid.boundingBox(), size = [0, 1, 2].map(i => +(b.max[i] - b.min[i]).toFixed(2));
    const off = spec.size && ['x', 'y', 'z'].some((a, i) => Math.abs(spec.size[a] - size[i]) > .5);
    result = solid; $('dwAdd').disabled = false;
    say(`${checked}Size: ${size.join(' × ')} mm\nVolume: ${Math.round(solid.volume())} mm³\n${off ? '⚠ Size differs from the drawing. Add a hint and read again.\n' : ''}${(spec.notes || []).map(n => '• ' + n).join('\n')}`);
  } catch (e) { say('Error: ' + e.message); }
  $('dwRead').disabled = false;
};

$('dwAdd').onclick = async () => {
  if (!result) return;
  dlg.close();
  await window.importMesh(new File([toSTL(result)], 'Drawing part.stl'));
};
})();
