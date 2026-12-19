/** Independent CPU differential of two exact tracked source commits.
 * No browser, renderer, network, GPU or actual audio playback is involved.
 * Requires the repository's installed TypeScript and both commits in local Git.
 * Usage: node tests/renderer/v10_meteor_closure_audit.cjs [old-ref] [new-ref]
 */
'use strict'
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { execFileSync } = require('node:child_process')
const ts = require('typescript')
const oldRef = process.argv[2] || '3a924206638011ed44111e8008c679a90c927261'
const newRef = process.argv[3] || 'c152af9e83261cdd4db6318dbabe14b5fafaa0c3'
const commit = ref => execFileSync('git', ['rev-parse', '--verify', ref + '^{commit}'], { encoding: 'utf8' }).trim()
const revisions = [commit(oldRef), commit(newRef)]
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'muse-meteor-closure-'))
const sourceFiles = ['effects/advancedState.ts', 'effects/advancedParams.ts', 'renderer/math.ts']
try {
  const mods = revisions.map((revision, i) => {
    const out = path.join(tmp, String(i))
    fs.mkdirSync(out, { recursive: true })
    fs.writeFileSync(path.join(out, 'package.json'), '{"type":"commonjs"}')
    for (const f of sourceFiles) {
      const target = path.join(out, f.replace(/\.ts$/, '.js'))
      fs.mkdirSync(path.dirname(target), { recursive: true })
      // Read exact tracked committed files, never the mutable working tree.
      const txt = execFileSync('git', ['show', revision + ':src/' + f], { encoding: 'utf8' })
      const compiled = ts.transpileModule(txt, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
        reportDiagnostics: true
      })
      if (compiled.diagnostics?.some(d => d.category === ts.DiagnosticCategory.Error)) {
        throw new Error('Transpilation failed for relative source ' + f)
      }
      fs.writeFileSync(target, compiled.outputText)
    }
    return {
      state: require(path.join(out, 'effects/advancedState.js')),
      params: require(path.join(out, 'effects/advancedParams.js'))
    }
  })
  const [a, b] = mods
  const ids = a.params.ADVANCED_EFFECT_IDS
  if (JSON.stringify(a.params.ADVANCED_EFFECT_PARAMS) !== JSON.stringify(b.params.ADVANCED_EFFECT_PARAMS)) throw Error('unexpected descriptor change')
  if (JSON.stringify(ids) !== JSON.stringify(b.params.ADVANCED_EFFECT_IDS)) throw Error('unexpected effect registry change')
  const seeds = [0, 0x63ca, 0x63ca + 719, 0x7fffffff, 0xffffffff]
  const times = [0, .15, .58, 1.5, 3.1, 4.9, 5.1, 15.03, 31.9999, 75]
  const qualities = ['low', 'balanced', 'high']
  const aspects = [16 / 9, 9 / 16]
  const motions = ['normal', 'reduced']
  const responses = [undefined, 0, .18, .2, .5, 1]
  const audios = [
    { timeSec: 0, energy: 0, low: 0, mid: 0, high: 0, onset: 0, spectrum: new Float32Array(32) },
    { timeSec: 0, energy: .75, low: .3, mid: .4, high: .6, onset: .9, spectrum: Float32Array.from({ length: 32 }, (_, i) => (i % 7) / 6) }
  ]
  const totals = { nonMeteor: 0, meteorExpectedIdentical: 0, meteorHighPositive: 0, meteorHighChanged: 0,
    unexpectedDifferences: 0, statesDifferent: 0, instanceCountDifferent: 0, meteorEventsDifferent: 0 }
  const failures = []
  const remember = row => { if (failures.length < 8) failures.push(row) }
  for (const id of ids) for (const seed of seeds) for (const timeSec of times) for (const quality of qualities)
    for (const aspect of aspects) for (const motion of motions) for (const response of responses) for (const audio0 of audios) {
      const params = response === undefined ? {} : { audioResponse: response }
      const f = { effectId: id, seed, timeSec, quality, aspect, pixelHeight: 360, motion, params, audio: { ...audio0, timeSec } }
      const sa = a.state.readAdvancedState(f), sb = b.state.readAdvancedState(f)
      const identity = [id, seed, timeSec, quality, aspect, response ?? 'default', motion, audio0.onset]
      if (JSON.stringify(sa) !== JSON.stringify(sb)) {
        totals.statesDifferent++; remember(['state', ...identity])
      }
      const xa = new Float32Array(a.state.MAX_INSTANCES * a.state.INSTANCE_STRIDE)
      const xb = new Float32Array(b.state.MAX_INSTANCES * b.state.INSTANCE_STRIDE)
      const na = a.state.buildEffectInstances(sa, xa), nb = b.state.buildEffectInstances(sb, xb)
      if (na !== nb) { totals.instanceCountDifferent++; remember(['count', ...identity, na, nb]) }
      const identical = Buffer.from(xa.buffer).equals(Buffer.from(xb.buffer))
      const expectedBranch = id === 'meteors' && sb.response > .18 && sb.strengthAudio > 0 && sb.motion === 'normal'
      if (id !== 'meteors') totals.nonMeteor++
      else if (expectedBranch) {
        totals.meteorHighPositive++; if (!identical) totals.meteorHighChanged++
      } else totals.meteorExpectedIdentical++
      if (!expectedBranch && !identical) { totals.unexpectedDifferences++; remember(['buffer', ...identity, na, nb]) }
      if (id === 'meteors') {
        for (let i = 0; i < 15; i++) {
          if (JSON.stringify(a.state.meteorEvent(sa, i)) !== JSON.stringify(b.state.meteorEvent(sb, i))) {
            totals.meteorEventsDifferent++; remember(['event', ...identity, i]); break
          }
        }
      }
    }
  const cases = totals.nonMeteor + totals.meteorExpectedIdentical + totals.meteorHighPositive
  console.log(JSON.stringify({
    scope: 'Exact committed source CPU differential with synthesized inputs; no browser, GPU, audio output or physical timing',
    revisions, sourceFiles, cases, totals, failures
  }, null, 2))
  if (cases !== 72000 || failures.length || totals.unexpectedDifferences || totals.statesDifferent ||
      totals.instanceCountDifferent || totals.meteorEventsDifferent || !totals.meteorHighChanged) process.exitCode = 1
} finally {
  fs.rmSync(tmp, { recursive: true, force: true })
}
