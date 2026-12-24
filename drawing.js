/* HOLOCAD: Drawing → 3D. AI đọc bản vẽ, Manifold dựng khối, nhập vào dự án như file STL. */
(() => {
const PROMPT = `You are an expert mechanical draughtsman. Read this dimensioned technical drawing (orthographic views, sections, maybe isometric) and reconstruct the single solid part. Return ONLY JSON:
{"error":string|null,"size":{"x":n,"y":n,"z":n},"notes":[string],"ops":[OP]}
Coordinates in mm: X = right in the front view, Y = depth away from the front viewer (bottom of the top view is Y=0), Z = up. Origin = front-left-bottom corner of the bounding box. Check the projection method (first or third angle) and use view alignment to decide positions.
OP is applied in order; "op" is "add", "cut" or "keep" (intersection):
1) {"op","type":"extrude","plane":"XY"|"XZ"|"YZ","from":n,"to":n, "path":[[u,v],...]} or "circle":[u,v,r] instead of path. XY: u=X,v=Y, from/to along Z. XZ: u=X,v=Z along Y. YZ: u=Y,v=Z along X. A path point may be an arc from the previous point: {"to":[u,v],"center":[u,v],"ccw":true|false} (ccw as seen with u right, v up).
2) {"op","type":"cylinder","axis":"x"|"y"|"z","start":[x,y,z],"h":n,"r1":n,"r2":n} (r1 != r2 gives a cone; goes from start toward +axis). Use for holes, counterbores, countersinks.
3) {"op","type":"revolve","axis":"x"|"y"|"z","origin":[x,y,z],"profile":[[radius,height],...]} for turned parts.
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

if (typeof document === 'undefined') { module.exports = { build, toSTL }; return; }

const ws = document.getElementById('workspaceView');
if (!ws) return;
ws.insertAdjacentHTML('beforeend', `<button id="dwOpen" type="button">📐 Technical drawing → 3D</button>`);
document.body.insertAdjacentHTML('beforeend', `<style>
#dwOpen{position:fixed;left:50%;bottom:56px;translate:-50% 0;z-index:30;padding:9px 16px;border:1px solid #00f3ff88;background:#08101ff2;color:#dffcff;font:600 14px Rajdhani,sans-serif;cursor:pointer}
#dw{margin:auto;width:min(460px,94vw);max-height:90vh;padding:20px;border:1px solid #00f3ff66;background:#0a0f1e;color:#e6f1ff;font:14px/1.5 system-ui,sans-serif}
#dw::backdrop{background:#000a}#dw :is(input,select,textarea){width:100%;margin:4px 0 10px;padding:8px;background:#050811;color:inherit;border:1px solid #ffffff33}
#dw button{padding:9px 14px;margin:4px 6px 0 0;border:1px solid #00f3ff88;background:none;color:inherit;cursor:pointer}#dw button:disabled{opacity:.4}#dw a{color:#00f3ff}#dwMsg{white-space:pre-wrap;margin-top:10px}
</style><dialog id="dw"><b>Technical drawing → 3D (AI)</b>
<p>Only for technical drawings with dimensions. For photos or artwork, use the image-to-blocks tool instead. Your image is sent to Google Gemini using your own key.</p>
Gemini API key (<a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">get one</a>, saved in this browser only)<input id="dwKey" type="password" autocomplete="off">
Model<select id="dwModel"><option>gemini-4-hydrogen</option><option>gemini-3.8-flash</option><option>gemini-3.5-flash-lite</option></select>
Drawing (PNG, JPG, WEBP, PDF)<input id="dwFile" type="file" accept="image/png,image/jpeg,image/webp,application/pdf">
Hint or correction (optional)<textarea id="dwHint" rows="2"></textarea>
<button id="dwRead" type="button">Read drawing</button><button id="dwAdd" type="button" disabled>Add to project</button><button id="dwClose" type="button">Close</button>
<div id="dwMsg" aria-live="polite"></div></dialog>`);
const $ = id => document.getElementById(id), dlg = $('dw'), say = t => { $('dwMsg').textContent = t; };
const get = k => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } };
const set = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
let result;
$('dwOpen').onclick = () => { $('dwKey').value = get('holocad.geminiKey'); if (get('holocad.geminiModel')) $('dwModel').value = get('holocad.geminiModel'); dlg.showModal(); };
$('dwClose').onclick = () => dlg.close();
dlg.addEventListener('keydown', e => e.stopPropagation());
$('dwFile').onchange = () => { result = null; $('dwAdd').disabled = true; say(''); };

$('dwRead').onclick = async () => {
  const key = $('dwKey').value.trim(), file = $('dwFile').files[0], model = $('dwModel').value;
  if (!key || !file) return say('Enter your API key and choose a drawing.');
  if (file.size > 12e6) return say('File is too large (max 12 MB).');
  set('holocad.geminiKey', key); set('holocad.geminiModel', model);
  $('dwRead').disabled = true; $('dwAdd').disabled = true; result = null;
  say('Reading the drawing… this can take a minute.');
  try {
    const data = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result.split(',')[1]); r.onerror = rej; r.readAsDataURL(file); });
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, signal: AbortSignal.timeout(180000),
      body: JSON.stringify({ contents: [{ parts: [{ inline_data: { mime_type: file.type, data } }, { text: `${PROMPT}\nWrite "notes" and "error" in English.\nUser hint: ${$('dwHint').value}` }] }], generationConfig: { responseMimeType: 'application/json' } })
    });
    const j = await r.json();
    if (!r.ok) throw Error(r.status === 429 ? 'Quota used up. Wait, or pick another model.' : j.error?.message || 'Request failed');
    const text = (j.candidates?.[0]?.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join('');
    const spec = JSON.parse(text.replace(/```json|```/g, ''));
    if (spec.error) throw Error(spec.error);
    const w = await (window.manifoldLib ||= import('https://cdn.jsdelivr.net/npm/manifold-3d@3.5.4/manifold.js').then(async m => { const x = await m.default(); x.setup(); return x; }));
    const solid = build(w, spec), b = solid.boundingBox(), size = [0, 1, 2].map(i => +(b.max[i] - b.min[i]).toFixed(2));
    const off = spec.size && ['x', 'y', 'z'].some((a, i) => Math.abs(spec.size[a] - size[i]) > .5);
    result = solid; $('dwAdd').disabled = false;
    say(`Size: ${size.join(' × ')} mm\nVolume: ${Math.round(solid.volume())} mm³\n${off ? '⚠ Size differs from the drawing. Add a hint and read again.\n' : ''}${(spec.notes || []).map(n => '• ' + n).join('\n')}`);
  } catch (e) { say('Error: ' + e.message); }
  $('dwRead').disabled = false;
};

$('dwAdd').onclick = async () => {
  if (!result) return;
  dlg.close();
  await window.importMesh(new File([toSTL(result)], 'Drawing part.stl'));
};
})();
