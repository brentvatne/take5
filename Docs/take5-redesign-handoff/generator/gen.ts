// Renders every Panel section as Paper HTML from a real patch, using the app's own knobPosition and formatting.
import { base64Decode } from '../../../src/core/hex';
import { parseSysExStream, ProgramDump } from '../../../src/core/sysex';
import { SYNTHETIC_BANK_BASE64 } from '../../../src/core/synthetic-bank';
import { Patch, formatValue } from '../../../src/core/patch';
import { knobPosition, panelSection, type PanelControl } from '../../../src/core/panel';
import { bundledSchema, parameterById } from '../../../src/core/schema';

const name = process.argv[2] ?? 'Synth Saw Bass';
const liveRaw = new Map((process.argv[3] ?? '').split(',').filter(Boolean).map(kv => { const [k, v] = kv.split('='); return [k, Number(v)] as [string, number]; }));
const live = new Set(liveRaw.keys());
const patch = parseSysExStream(base64Decode(SYNTHETIC_BANK_BASE64)).messages.map(m => new Patch(ProgramDump.decode(m))).find(p => p.name.trim() === name)!;

const C = { voice: '#4D4F58', main: '#2B2C31', text: '#F4F4F6', value: '#D9DAE0', live: '#FFB37A', candidate: '#E0A12B', tick: '#E6E7EC' };
const f = (n: number) => +n.toFixed(1);
const label = (t: string, size = 12) => `<div style="font-family:'Saira Semi Condensed'; font-size:${size}px; line-height:${size + 2}px; font-weight:700; color:${C.text}; text-transform:uppercase; white-space:nowrap;">${t}</div>`;
const valueText = (t: string, id: string) => `<div style="font-family:'SF Mono', Menlo, monospace; font-size:12px; line-height:14px; color:${live.has(id) ? C.live : C.value}; white-space:nowrap;">${t}</div>`;
const valueLine = (t: string, id: string) => unconfirmed(valueText(t, id), id);


const fxRoles: Record<string, [string, string, string]> = {
  'Stereo Delay': ['Time', 'Mix', 'Feedback'], BBD: ['Time', 'Mix', 'Feedback'], 'Tape Delay 1': ['Time', 'Mix', 'Feedback'], 'Tape Delay 2': ['Time', 'Mix', 'Feedback'],
  Chorus: ['Rate', 'Depth', 'LPF cutoff'], Flanger: ['Rate', 'Depth', 'Feedback'], Phaser: ['Rate', 'Depth', 'Feedback'], 'High-pass Filter': ['Frequency', 'Mix', 'Resonance'],
  Distortion: ['Gain', 'Output level', 'Tone'], 'Ring Mod': ['Carrier freq', 'Mix', 'Pitch track'], 'Rotating Speaker': ['Speed', 'Drive', 'Mic distance'], 'Lo-Fi': ['W&F speed', 'W&F amount', 'Tape drive'],
};
const fxRole = (id: string) => { const roles = fxRoles[(patch.value('fx.type')?.formatted ?? '').replace(/ \?$/, '')]; const i = ['fx.time', 'fx.mix', 'fx.misc'].indexOf(id); return roles && i >= 0 ? roles[i] : null; };
// The knob's meaning for the selected effect, in the screen's type, under the silkscreen label.
const sub = (id: string) => { if (!['fx.time', 'fx.mix', 'fx.misc'].includes(id)) return ''; const r = fxRole(id) ?? '&nbsp;'; return `<div style="height:13px; font-family:'Pixelify Sans'; font-size:11px; line-height:13px; font-weight:500; color:#9CC2F5; text-shadow:0 0 5px #6FA8FF99; text-transform:uppercase; white-space:nowrap;">${r}</div>`; };
function knobSvg(size: number, pos: { value: number } | null, ring?: string, ghost?: number) {
  const c = size / 2, ang = (p: number) => ((-135 + 270 * p) * Math.PI) / 180;
  const pt = (r: number, a: number) => [f(c + r * Math.sin(a)), f(c - r * Math.cos(a))];
  let s = `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">`;
  if (ring) s += `<circle cx="${c}" cy="${c}" r="${f(c * 0.74)}" fill="none" stroke="${ring}" stroke-width="${f(size * 0.05)}"/>`;
  let dpath = '';
  for (let i = 0; i < 11; i++) {
    const a = ang(i / 10), [x1, y1] = pt(c - size * 0.1, a), [x2, y2] = pt(c - 0.5, a);
    dpath += `M${x1} ${y1}L${x2} ${y2}`;
  }
  s += `<path d="${dpath}" stroke="${ring ?? C.tick}" stroke-width="${f(Math.max(1.2, size / 32))}" stroke-linecap="round"/>`;
  const rBody = c * 0.66, rCap = rBody * 0.62;
  if (!pos) {
    s += `<circle cx="${c}" cy="${c}" r="${f(rBody)}" fill="none" stroke="#8E909B" stroke-width="1.5" stroke-dasharray="3 3"/>`;
    return s + '</svg>';
  }
  s += `<circle cx="${c}" cy="${c}" r="${f(rBody)}" fill="#0F0F10" stroke="#2C2C30" stroke-width="1"/><circle cx="${c}" cy="${c}" r="${f(rCap)}" fill="#C4C5CB"/>`;
  if (ghost !== undefined) {
    const [g1x, g1y] = pt(rCap * 1.12, ang(ghost)), [g2x, g2y] = pt(rBody * 0.96, ang(ghost));
    s += `<line x1="${g1x}" y1="${g1y}" x2="${g2x}" y2="${g2y}" stroke="#FFB37A" stroke-opacity="0.85" stroke-width="${f(Math.max(2, size / 16))}" stroke-linecap="round"/>`;
  }
  // Two-tone pointer: dark across the light cap, white across the black skirt, so the angle reads at both.
  const a = ang(pos.value), sw = f(Math.max(2.2, size / 14));
  const [cx1, cy1] = pt(rCap * 0.15, a), [cx2, cy2] = pt(rCap * 0.92, a), [bx1, by1] = pt(rCap * 1.12, a), [bx2, by2] = pt(rBody * 0.96, a);
  return s + `<line x1="${cx1}" y1="${cy1}" x2="${cx2}" y2="${cy2}" stroke="#1B1B1E" stroke-width="${sw}" stroke-linecap="round"/><line x1="${bx1}" y1="${by1}" x2="${bx2}" y2="${by2}" stroke="#FFFFFF" stroke-width="${sw}" stroke-linecap="round"/></svg>`;
}

function encoderSvg(index: number | null) {
  let s = '<svg width="56" height="56" viewBox="-5 0 48 48">';
  for (let i = 0; i < 5; i++) {
    const a = ((-60 + 30 * i) * Math.PI) / 180, x = f(19 + 21 * Math.sin(a)), y = f(29 - 21 * Math.cos(a)), lit = i === index;
    if (lit) s += `<circle cx="${x}" cy="${y}" r="4.5" fill="#FF8A3D" opacity="0.35"/>`;
    s += `<circle cx="${x}" cy="${y}" r="2.6" fill="${lit ? '#FFC07A' : '#7A1A1C'}"/>`;
  }
  return s + '<circle cx="19" cy="29" r="15.2" fill="#0F0F10" stroke="#2C2C30" stroke-width="1"/><circle cx="19" cy="29" r="9.42" fill="#C4C5CB"/></svg>';
}

const button = (lit: boolean, w = 30, h = 22) => lit
  ? `<div style="width:${w}px; height:${h}px; border-radius:4px; background-color:#D9231F; box-shadow:inset 0 0 0 1px #FF5A48, inset 0 0 8px #FF9A80, 0 0 10px #E0302A99;"></div>`
  : `<div style="width:${w}px; height:${h}px; border-radius:4px; background-color:#1E1E21; box-shadow:inset 0 0 0 1px #46474D, inset 0 -3px 0 #141416, 0 2px 0 #121214;"></div>`;
const isCandidate = (id: string) => parameterById(id)?.confidence === 'documentedCandidate';
const candidateDot = (_id: string) => '';
// A candidate (documented, unconfirmed) mapping is marked by a fine dotted underline, not an extra mark.
const unconfirmed = (html: string, id: string) => isCandidate(id) ? `<div style="border-bottom:1px dotted #A9AAB4; padding-bottom:1px;">${html}</div>` : html;

function control(c: PanelControl, opts: { size?: number; width?: number } = {}) {
  const d = parameterById(c.id), v = patch.value(c.id), oldRaw = v?.raw ?? null;
  const raw = liveRaw.has(c.id) ? liveRaw.get(c.id)! : oldRaw;
  const newText = d && raw !== null ? formatValue(raw, d) : v ? v.formatted : '—';
  const text = liveRaw.has(c.id) && v ? (`${v.formatted}→${newText}`.length <= 9 ? `<span style="color:#8E909B;">${v.formatted}</span>→${newText}` : newText) : newText;
  const w = opts.width ?? 58;
  if (c.kind === 'knob') {
    const size = c.large ? 96 : opts.size ?? 40;
    const pos = d ? knobPosition(d, raw) : null, was = d && liveRaw.has(c.id) ? knobPosition(d, oldRaw)?.value : undefined;
    // Oscillator Shape knobs carry the waveforms they morph through, as printed on the panel:
    // sine at the start, sawtooth upper left, wide pulse upper right, narrow pulse at the end.
    const isShape = /^osc\d\.shape$/.test(c.id);
    const glyph = (d: string, x: number, y: number) => `<svg width="14" height="9" viewBox="0 0 14 9" style="position:absolute; left:${x}px; top:${y}px;"><path d="${d}" fill="none" stroke="${C.text}" stroke-width="1.2" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
    const knobArt = isShape
      ? `<div style="position:relative; width:${size + 32}px; height:${size}px; display:flex; justify-content:center;">${knobSvg(size, pos, undefined, was)}${glyph('M1 5C3 0 5 0 7 4.5S11 9 13 4', 0, size - 8)}${glyph('M1 8L6 1V8L11 1V8', 0, -1)}${glyph('M1 8V1H7V8H13V1', size + 18, -1)}${glyph('M1 8V1H3V8H13V1', size + 18, size - 8)}</div>`
      : knobSvg(size, pos, c.large ? '#F0782D' : undefined, was);
    return `<div layer-name="${c.label}" style="width:${c.large ? 110 : Math.max(w, isShape ? size + 34 : 0)}px; display:flex; flex-direction:column; align-items:center; gap:3px; position:relative;">${knobArt}${candidateDot(c.id)}${label(c.label, c.large ? 13 : 12)}${sub(c.id)}${valueLine(text, c.id)}</div>`;
  }
  if (c.kind === 'steps') {
    const range = d?.storedRange, index = raw !== null && range ? raw - range[0] : null;
    return `<div layer-name="${c.label}" style="width:${w + 12}px; display:flex; flex-direction:column; align-items:center; gap:2px; position:relative;">${encoderSvg(index)}${label(c.label)}${valueLine(text, c.id)}</div>`;
  }
  if (c.kind === 'toggle') {
    const box = opts.size ?? 40;
    return `<div layer-name="${c.label}" style="width:${w}px; display:flex; flex-direction:column; align-items:center; gap:3px; position:relative;"><div style="height:${box}px; display:flex; align-items:center;">${button(raw === 1)}</div>${unconfirmed(label(c.label), c.id)}<div style="height:14px;"></div></div>`;
  }
  if (c.kind === 'choice') {
    const e = d?.display.enum ? bundledSchema.enums[d.display.enum] : undefined;
    const glyphs: Record<string, string> = { Triangle: 'M1 9L5 2L9 9L13 2', Sawtooth: 'M1 9L7 2V9L13 2V9', 'Reverse Sawtooth': 'M1 2L7 9V2L13 9V2', Square: 'M1 9V2H7V9H13V2', 'S&H': 'M1 6H4V2H7V8H10V4H13' };
    const rows = (e?.labels ?? []).map((l, i) => `<div style="display:flex; align-items:center; gap:6px; height:14px;"><div style="width:6px; height:6px; border-radius:3px; background-color:${i === raw ? '#FF3B45' : '#5A1A1E'}; ${i === raw ? 'box-shadow:0 0 6px #FF3B45;' : ''}"></div>${glyphs[l] ? `<svg width="14" height="11" viewBox="0 0 14 11"><path d="${glyphs[l]}" fill="none" stroke="${C.text}" stroke-width="1.3" stroke-linejoin="round" stroke-linecap="round"/></svg>` : `<div style="font-family:'Saira Semi Condensed'; font-size:11px; font-weight:600; color:${C.text};">${l}</div>`}</div>`).join('');
    return `<div layer-name="${c.label}" style="display:flex; flex-direction:column; gap:3px; position:relative; padding:0 6px 2px 0; ${isCandidate(c.id) ? 'border-bottom:1px dotted #A9AAB4;' : ''}">${rows}</div>`;
  }
  // text: a small screen readout
  return `<div layer-name="${c.label}" style="width:136px; flex-shrink:0; display:flex; flex-direction:column; align-items:center; gap:3px;"><div style="height:${opts.size ?? 40}px; display:flex; align-items:center;"><div style="width:128px; text-align:center; white-space:nowrap; padding:3px 0; border-radius:2px; background-color:#07090D; font-family:'Pixelify Sans'; font-size:14px; line-height:17px; font-weight:500; color:#EAF6FF; text-shadow:0 0 6px #BFE2FF99;">${text}</div></div>${label(c.label)}<div style="height:14px;"></div></div>`;
}

const ctl = (id: string) => panelSection(id);
const find = (sid: string, cid: string) => ctl(sid).rows.flatMap(r => r.controls).find(c => c.id === cid)!;
const card = (title: string, body: string, voice: boolean) => voice
  ? `<div layer-name="${title}" style="display:flex; flex-direction:column; gap:4px; padding:12px 10px 8px 10px; border-radius:10px; background-color:${C.voice};"><div style="flex-grow:1; flex-shrink:1; flex-basis:0px; display:flex; flex-direction:column; justify-content:center;">${body}</div><div style="display:flex; justify-content:center; padding-top:12px;">${label(title, 19)}</div></div>`
  : `<div layer-name="${title}" style="display:flex; flex-direction:column; gap:8px; padding:10px 10px 12px 10px; border-radius:10px; background-color:${C.main};"><div style="display:flex; justify-content:center;">${label(title, 15)}</div>${body}</div>`;
const row = (inner: string, extra = '') => `<div style="display:flex; align-items:flex-end; justify-content:space-around; ${extra}">${inner}</div>`;
const col = (inner: string, extra = '') => `<div style="display:flex; flex-direction:column; align-items:center; gap:10px; ${extra}">${inner}</div>`;
const rotated = (t: string) => `<div style="width:18px; height:80px; display:flex; align-items:center; justify-content:center;"><div style="transform:rotate(-90deg); white-space:nowrap;">${label(t, 13)}</div></div>`;


const headerButton = (id: string, text: string, align: 'left' | 'right') => {
  const raw = patch.value(id)?.raw ?? null;
  const dot = '';
  const key = button(raw === 1, 26, 18);
  return `<div layer-name="${text}" style="width:96px; display:flex; align-items:center; gap:6px; justify-content:${align === 'left' ? 'flex-start' : 'flex-end'};">${align === 'left' ? key + unconfirmed(label(text, 12), id) : unconfirmed(label(text, 12), id) + key}</div>`;
};
const headerCard = (title: string, body: string, left = '', right = '') => `<div layer-name="${title}" style="display:flex; flex-direction:column; gap:24px; padding:12px 12px 14px 12px; border-radius:10px; background-color:${C.main};"><div style="display:flex; align-items:center; justify-content:space-between;">${left || '<div style="width:96px;"></div>'}${label(title, 15)}${right || '<div style="width:96px;"></div>'}</div><div style="flex-grow:1; flex-shrink:1; flex-basis:0px; display:flex; flex-direction:column; justify-content:center;">${body}</div></div>`;
const out: Record<string, string> = {};
// Oscillators: every control sits in a cell of the same height, bottom-aligned, so Octave, Pitch and Shape
// line up across each row; Sync sits in its own column, centred between the two rows, as on the panel.
{
  const cell = (html: string) => `<div style="height:100px; display:flex; flex-direction:column; justify-content:flex-end;">${html}</div>`;
  const r = (n: number) => `<div style="display:flex; align-items:flex-end; gap:4px;">${rotated(`OSC ${n}`)}${cell(control(find('oscillators', `osc${n}.octave`)))}${cell(control(find('oscillators', `osc${n}.fine`), { width: 70 }))}</div>`;
  const shapes = `<div style="display:flex; flex-direction:column; gap:10px;">${cell(control(find('oscillators', 'osc1.shape'), { width: 74 }))}${cell(control(find('oscillators', 'osc2.shape'), { width: 74 }))}</div>`;
  out.oscillators = card('Oscillators', `<div style="display:flex; align-items:center; justify-content:space-between;"><div style="display:flex; flex-direction:column; gap:10px;">${r(1)}${r(2)}</div><div style="display:flex; align-items:center;">${control(find('oscillators', 'osc.sync'), { width: 70 })}</div>${shapes}</div>`, true);
}

out.mixer = card('Mixer', `<div style="display:flex; align-items:center; justify-content:center; gap:18px;">${col(control(find('mixer', 'mixer.osc1')) + control(find('mixer', 'mixer.osc2')))}${control(find('mixer', 'osc.fm'), { width: 64 })}${col(control(find('mixer', 'mixer.sub')) + control(find('mixer', 'mixer.noise')))}</div>`, true);
out.filter = card('Filter', `<div style="display:flex; align-items:center; justify-content:center; gap:28px;">${col(control(find('filter', 'filter.resonance'), { width: 84 }) + control(find('filter', 'filter.drive'), { width: 84 }))}${control(find('filter', 'filter.cutoff'))}</div>`, true);
{
  // Routing as the panel shows it: destination LEDs beside each envelope, stepped by the Env Routing button.
  const routingRaw = patch.value('env.routing')?.raw ?? null;
  const dests: Record<number, string[]> = { 1: ['Filter', 'Aux'], 2: ['Amp', 'Filter+Amp', 'Filter+Gate'] };
  const litIndex = (n: number) => routingRaw === null ? -1 : n === 1 ? (routingRaw === 0 ? 0 : 1) : routingRaw;
  const leds = (n: number) => dests[n].map((d, i) => `<div style="display:flex; align-items:center; gap:4px;"><div style="width:6px; height:6px; border-radius:3px; background-color:${i === litIndex(n) ? '#FF3B45' : '#5A1A1E'}; ${i === litIndex(n) ? 'box-shadow:0 0 6px #FF3B45;' : ''}"></div><div style="font-family:'Saira Semi Condensed'; font-size:11px; line-height:13px; font-weight:600; color:${C.text}; white-space:nowrap; ${i === litIndex(n) ? 'border-bottom:1px dotted #A9AAB4;' : ''}">${d}</div></div>`).join('');
  const head = (n: number) => `<div style="display:flex; align-items:center; gap:12px; padding-left:4px;">${label(`Env ${n}`, 12)}<div style="display:flex; gap:10px;">${leds(n)}</div></div>`;
  const r = (n: number) => `<div style="display:flex; flex-direction:column; gap:12px;">${head(n)}<div style="display:flex; align-items:flex-start; justify-content:center; gap:2px;">${ctl('envelopes').rows[n - 1].controls.map(c => control(c, { size: 36, width: 58 })).join('')}</div></div>`;
  const routingButton = `<div layer-name="Env routing" style="display:flex; align-items:center; gap:8px; padding-left:4px;">${button(false, 30, 22)}${label('Env routing', 12)}</div>`;
  out.envelopes = card('Envelopes', `<div style="display:flex; flex-direction:column; gap:12px;">${r(1)}${r(2)}${routingButton}</div>`, true);
}

{
  const half = (n: number) => {
    const sync = ctl('lfo').rows[n - 1].controls.find(c => c.kind === 'toggle')!;
    return `<div style="flex-grow:1; flex-basis:0px; display:flex; flex-direction:column; gap:22px;"><div style="display:flex; align-items:center; justify-content:space-between;">${label(n === 1 ? 'LFO 1: Global' : 'LFO 2: Per voice', 12)}${headerButton(sync.id, 'Sync', 'right').replace('width:96px;', '')}</div><div style="flex-grow:1; display:flex; align-items:center; justify-content:space-around;">${ctl('lfo').rows[n - 1].controls.filter(c => c.kind !== 'toggle').map(c => control(c, { size: 38, width: 62 })).join('')}</div></div>`;
  };
  out.lfo = `<div layer-name="LFO" style="display:flex; gap:10px; padding:12px; border-radius:10px; background-color:${C.main};">${half(1)}<div style="width:1px; background-color:#FFFFFF33;"></div>${half(2)}</div>`;
}

out.clockArp = `<div layer-name="Clock and Arpeggiator" style="display:flex; flex-direction:column; gap:8px;">${headerCard('Clock', row(ctl('clock').rows[0].controls.map(c => control(c, { size: 40, width: 90 })).join('')))}${headerCard('Arpeggiator', row(ctl('arp').rows[0].controls.filter(c => c.kind !== 'toggle').map(c => control(c, { size: 40, width: 96 })).join('')), headerButton('arp.on', 'On', 'left'))}</div>`;
out.effect = headerCard('Effect', row([ctl('effect').rows[0].controls[1], ...ctl('effect').rows[1].controls].map(c => control(c, { size: 40, width: 72 })).join('')), headerButton('fx.on', 'On', 'left'), headerButton('fx.sync', 'Clk sync', 'right'));
out.reverb = headerCard('Reverb', row(ctl('reverb').rows[1].controls.map(c => control(c, { size: 38, width: 68 })).join('')), headerButton('reverb.on', 'On', 'left'));
out.character = headerCard('Character', row(ctl('character').rows[0].controls.map(c => control(c, { size: 40, width: 80 })).join('')).replace('Glide</div>','Glide rate</div>'));

out.clock = headerCard('Clock', row(ctl('clock').rows[0].controls.map(c => control(c, { size: 40, width: 90 })).join('')));
out.arp = headerCard('Arpeggiator', row(ctl('arp').rows[0].controls.filter(c => c.kind !== 'toggle').map(c => control(c, { size: 40, width: 96 })).join('')), headerButton('arp.on', 'On', 'left'));
{
  // Modulation: active routes as source → destination with a bipolar amount bar, like a patch cable.
  const routes = patch.modulationRoutes.filter(r => r.isActive);
  const bar = (amt: number | null) => {
    if (amt === null) return `<div style="width:90px; height:6px; border-radius:3px; border:1px dashed #8E909B;"></div>`;
    const w = Math.min(1, Math.abs(amt) / 127) * 45;
    return `<div style="position:relative; width:90px; height:6px; border-radius:3px; background-color:#1A1A1D; box-shadow:inset 0 0 0 1px #3A3B40;"><div style="position:absolute; left:44.5px; top:-3px; width:1px; height:12px; background-color:#8E909B;"></div><div style="position:absolute; top:0; height:6px; border-radius:3px; background-color:#F0782D; box-shadow:0 0 6px #F0782D88; ${amt >= 0 ? `left:45px; width:${w.toFixed(1)}px;` : `left:${(45 - w).toFixed(1)}px; width:${w.toFixed(1)}px;`}"></div></div>`;
  };
  const rowHtml = (r: typeof routes[number]) => `<div style="display:flex; align-items:center; gap:10px; height:36px; padding:0 4px; border-bottom:1px solid #FFFFFF12;"><div style="width:16px; font-family:'SF Mono', Menlo, monospace; font-size:11px; color:#8E909B;">${r.slot}</div><div style="flex:1; display:flex; align-items:center; gap:8px; min-width:0;">${label(r.sourceName(), 12)}<svg width="18" height="8" viewBox="0 0 18 8"><path d="M0 4H16M12 1L16 4L12 7" fill="none" stroke="#C5C6CF" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>${label(r.destinationName(), 12)}</div>${bar(r.amount)}<div style="width:34px; text-align:right; font-family:'SF Mono', Menlo, monospace; font-size:12px; color:${C.value};">${r.amount === null ? '?' : r.amount > 0 ? '+' + r.amount : String(r.amount)}</div></div>`;
  const total = patch.modulationRoutes.length;
  const right = `<div style="width:96px; display:flex; justify-content:flex-end; font-family:'SF Mono', Menlo, monospace; font-size:11px; color:#8E909B;">${routes.length} of ${total}</div>`;
  const body = `<div style="display:flex; flex-direction:column;">${routes.map(rowHtml).join('')}<div style="padding:10px 4px 0 4px; font-family:'SF Pro'; font-size:12px; color:#8E909B;">${total - routes.length} empty slots</div></div>`;
  out.modulation = headerCard('Modulation', body, '', right);
}
await Bun.write(`sections-${name.replace(/\W+/g, '-')}${liveRaw.size ? '-live' : ''}.json`, JSON.stringify(out));
for (const [k, v] of Object.entries(out)) console.log(k, v.length, v.includes('NaN') ? 'NaN!' : 'ok');
