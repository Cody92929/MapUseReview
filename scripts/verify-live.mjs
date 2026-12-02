import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createClient, isSuccessful } from 'genlayer-js'
import { studionet } from 'genlayer-js/chains'
import { canonical, digest, verifyDigest } from '../src/integrity.js'
import { read } from '../src/chain.js'
import { name, sourceFile } from './demo-plan.mjs'
import { verifyExternal } from './verify-sources.mjs'

const report = JSON.parse(readFileSync(new URL('../verification/studionet.json', import.meta.url)))
const client = createClient({ chain: studionet })
const contract = report.contract_address
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
let source = await client.getContractCode(contract)
if (typeof source === 'string') {
  if (source.startsWith('0x')) source = Buffer.from(source.slice(2), 'hex')
  else if (source.startsWith('#')) source = Buffer.from(source)
  else source = Buffer.from(source, 'base64')
}
assert.equal(sha(source), sha(readFileSync(new URL('../contracts/' + sourceFile, import.meta.url))))
assert.equal(sha(source), report.source_sha256)
assert.equal((await read(contract, 'get_info')).name, name)
for (const archived of report.reviews) {
  const current = await verifyDigest(await read(contract, 'get_report', archived.id))
  assert.equal(canonical(current), canonical(archived))
  assert.equal(await digest(current.evidence), current.evidence_sha256)
  await verifyExternal(current)
  console.log(current.route ?? current.verdict, current.id, 'external evidence verified')
}
for (const [label, tx] of Object.entries(report.transactions)) {
  const receipt = await client.getTransaction({ hash: tx.hash })
  assert.equal(receipt.statusName, 'FINALIZED')
  assert.ok(isSuccessful(receipt))
  assert.equal((receipt.to_address || receipt.recipient).toLowerCase(), contract.toLowerCase())
  console.log('FINALIZED', label, tx.hash)
}
