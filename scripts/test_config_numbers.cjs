const assert = require('node:assert/strict')
const fs = require('node:fs')
const test = require('node:test')
const ts = require('typescript')

// Load the delivered config schema with its real SDK, without bundling a
// separate copy of the coercion logic into this test.
require.extensions['.ts'] = (module, filename) => {
  const { outputText } = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    fileName: filename,
  })
  module._compile(outputText, filename)
}

const { knuthConf, shape } = require('../startos/fileModels/knuth.conf.ts')
const { NETWORKS, networkDbDir, nodeIdentityFiles } = require('../startos/utils.ts')
const {
  sigopFeeAfterUpdate,
  dustThresholdAfterUpdate,
} = require('../startos/versions/v1.9.0.1.ts')

test('Knuth peer lists survive config writes with or without a section', () => {
  for (const [raw, expected] of [
    ['net.peer=example.org:8333\n', ['example.org:8333']],
    ['[net]\npeer=example.org:8333\npeer=example.net:8333\n', ['example.org:8333', 'example.net:8333']],
  ]) {
    const conf = knuthConf.validate(knuthConf.readData(raw))
    assert.deepEqual(conf['net.peer'], expected)
    const lines = knuthConf.writeData(conf).split('\n').filter((line) => line.startsWith('net.peer'))
    assert.deepEqual(lines, expected.map((peer) => `net.peer=${peer}`))
  }
})

test('rewriting managed settings does not retain a conflicting section', () => {
  const conf = knuthConf.validate(knuthConf.readData('[rpc]\nport=18332\n[sv2]\nport=8442\nnoise=true\n'))
  assert.equal(conf['rpc.port'], 18332)
  assert.equal(conf['sv2.port'], 8442)
  const raw = knuthConf.writeData({ ...conf, 'rpc.port': 48332 })
  assert.equal(knuthConf.validate(knuthConf.readData(raw))['sv2.noise'], true)
  assert.deepEqual(raw.split('\n').filter((line) => line.startsWith('rpc.port')), ['rpc.port=48332'])
})

test('default I2P and Stratum V2 identities are per-network and outside chain directories', () => {
  const identities = NETWORKS.flatMap((network) => nodeIdentityFiles(network).map(({ path }) => path))
  assert.equal(new Set(identities).size, identities.length)
  for (const network of NETWORKS) {
    for (const path of identities) {
      assert.ok(!path.startsWith(`${networkDbDir(network)}/`))
    }
  }
})

test('numeric INI values retain ordinary finite values', () => {
  const parsed = shape.parse({
    'net.inbound_port': '48333',
    'node.byte_fee_satoshis': '0.25',
    'node.sigop_fee_satoshis': 100,
  })
  assert.equal(parsed['net.inbound_port'], 48333)
  assert.equal(parsed['node.byte_fee_satoshis'], 0.25)
  assert.equal(parsed['node.sigop_fee_satoshis'], 100)
})

for (const invalid of ['abc', 'Infinity', '-Infinity', '1e999', NaN, Infinity, -Infinity]) {
  test(`invalid numeric INI value ${String(invalid)} uses declared defaults`, () => {
    const parsed = shape.parse({
      'net.inbound_port': invalid,
      'node.byte_fee_satoshis': invalid,
      'node.sigop_fee_satoshis': invalid,
    })
    assert.equal(parsed['net.inbound_port'], 8333)
    assert.equal(parsed['node.byte_fee_satoshis'], 1)
    assert.equal(parsed['node.sigop_fee_satoshis'], 0)
  })
}

test("a missing sigop fee is no fee, kth's BCH default", () => {
  assert.equal(shape.parse({})['node.sigop_fee_satoshis'], 0)
})

// Versions before 1.9.0:1 stored 100 as the package default.
for (const from of ['1.9.0:0', '1.8.1:0', '1.7.0:2', '1.7.0:1.1', '1.5.2:1', '1.3.0:5']) {
  test(`an update from ${from} sets the old default 100 to 0`, () => {
    assert.equal(sigopFeeAfterUpdate(100, from), 0)
  })
}

test('an update keeps a sigop fee the operator chose', () => {
  for (const stored of [0, 1, 50, 99.5, 101, 1000]) {
    assert.equal(sigopFeeAfterUpdate(stored, '1.9.0:0'), undefined)
  }
  assert.equal(sigopFeeAfterUpdate(undefined, '1.9.0:0'), undefined)
})

test('an update from 1.9.0:1 or later keeps 100, set after the default changed', () => {
  for (const from of ['1.9.0:1', '1.9.0:2', '1.10.0:0']) {
    assert.equal(sigopFeeAfterUpdate(100, from), undefined)
  }
})

test('without a single data version the sigop fee is kept', () => {
  assert.equal(sigopFeeAfterUpdate(100, null), undefined)
  assert.equal(sigopFeeAfterUpdate(100, 'not a version'), undefined)
})

test("a missing dust threshold refuses no output, kth's BCH default", () => {
  assert.equal(shape.parse({})['node.minimum_output_satoshis'], 0)
})

// Versions before 1.9.0:1 stored 546 as the package default.
for (const from of ['1.9.0:0', '1.8.1:0', '1.7.0:2', '1.7.0:1.2', '1.5.2:1', '1.3.0:5']) {
  test(`an update from ${from} sets the old dust default 546 to 0`, () => {
    assert.equal(dustThresholdAfterUpdate(546, from), 0)
  })
}

test('an update keeps a dust threshold the operator chose', () => {
  for (const stored of [0, 1, 540, 545, 547, 1000]) {
    assert.equal(dustThresholdAfterUpdate(stored, '1.9.0:0'), undefined)
  }
  assert.equal(dustThresholdAfterUpdate(undefined, '1.9.0:0'), undefined)
})

test('an update from 1.9.0:1 or later keeps a dust threshold of 546', () => {
  for (const from of ['1.9.0:1', '1.9.0:2', '1.10.0:0']) {
    assert.equal(dustThresholdAfterUpdate(546, from), undefined)
  }
  assert.equal(dustThresholdAfterUpdate(546, null), undefined)
  assert.equal(dustThresholdAfterUpdate(546, 'not a version'), undefined)
})

test('the two old defaults are reset apart: 546 is not a sigop fee default', () => {
  assert.equal(sigopFeeAfterUpdate(546, '1.9.0:0'), undefined)
  assert.equal(dustThresholdAfterUpdate(100, '1.9.0:0'), undefined)
})
