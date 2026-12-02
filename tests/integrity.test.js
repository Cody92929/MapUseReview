import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { digest, verifyDigest } from '../src/integrity.js'
import { normalizeAddress } from '../src/chain.js'

const archive = JSON.parse(readFileSync(new URL('../verification/studionet.json', import.meta.url)))
test('archived cases reproduce their report and evidence fingerprints', async () => {
  assert.ok(archive.reviews.length >= 2)
  for (const report of archive.reviews) {
    await verifyDigest(report)
    assert.equal(await digest(report.evidence), report.evidence_sha256)
  }
})
test('an altered source quotation or editorial decision fails verification', async () => {
  const report = archive.reviews[0]
  const edited = { ...report, evidence: { ...report.evidence, excerpt: report.evidence.excerpt + '.' } }
  await assert.rejects(verifyDigest(edited), /fingerprint/)
})
test('wallet reads use the same checksummed contract address as the deployment', () => {
  assert.equal(normalizeAddress(archive.contract_address.toLowerCase()), archive.contract_address)
})
