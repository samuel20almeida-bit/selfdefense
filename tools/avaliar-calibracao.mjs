// Roda o detector sobre um arquivo de calibração gravado pelo app e mostra,
// trecho por trecho do roteiro, o que foi contado.
//
// Uso: node tools/avaliar-calibracao.mjs caminho/do/arquivo.json [opções em JSON]
// Ex.: node tools/avaliar-calibracao.mjs calibracao.json '{"sensitivity":0.8}'
import fs from 'node:fs';
import { StrikeDetector } from '../src/strikes.js';

const [file, optsJson] = process.argv.slice(2);
if (!file) {
  console.error('Uso: node tools/avaliar-calibracao.mjs arquivo.json [opções]');
  process.exit(1);
}
const rec = JSON.parse(fs.readFileSync(file, 'utf8'));
const opts = optsJson ? JSON.parse(optsJson) : {};
const empty = { x: 0, y: 0, z: 0, visibility: 0 };
const img = (a) => a && a.map((p) => (p ? { x: p[0], y: p[1], visibility: p[2] } : empty));
const wld = (a) => a && a.map((p) => (p ? { x: p[0], y: p[1], z: p[2] } : empty));

const det = new StrikeDetector({ stance: rec.stance, sensitivity: rec.sensitivity, ...opts });
const events = [];
for (const f of rec.frames) {
  events.push(...det.update({ image: img(f.image), world: wld(f.world), width: rec.width, height: rec.height }, f.t * 1000));
}

const fps = rec.frames.length / (rec.frames.at(-1)?.t || 1);
console.log(`${rec.frames.length} quadros (~${fps.toFixed(0)} fps), modelo ${rec.model}, base ${rec.stance}`);
console.log(`pose detectada em ${Math.round((100 * rec.frames.filter((f) => f.image).length) / rec.frames.length)}% dos quadros\n`);
let from = 0;
for (const seg of rec.script) {
  const inSeg = events.filter((e) => e.t / 1000 >= from && e.t / 1000 < seg.until);
  const count = {};
  for (const e of inSeg) count[`${e.side === 'left' ? 'esq' : 'dir'} ${e.type}`] = (count[`${e.side === 'left' ? 'esq' : 'dir'} ${e.type}`] ?? 0) + 1;
  const appCount = rec.events.filter((e) => e.t >= from && e.t < seg.until).length;
  console.log(`${seg.label.padEnd(8)} ${String(from).padStart(2)}-${seg.until}s  detector agora: ${inSeg.length} ${JSON.stringify(count)}  (no celular: ${appCount})`);
  from = seg.until;
}
