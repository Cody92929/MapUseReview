import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'

const hash = value => createHash('sha256').update(value).digest('hex')
async function getRaw(url) {
  assert.match(url, /^https:\/\/raw\.githubusercontent\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/[a-f0-9]{40}\//)
  const response = await fetch(url, { signal: AbortSignal.timeout(25000) })
  if (!response.ok) throw new Error('Source returned HTTP ' + response.status)
  return Buffer.from(await response.arrayBuffer())
}

export async function verifyExternal(record) {
  const source = record.evidence
  const expectedRaw = source.permalink.replace('https://github.com/', 'https://raw.githubusercontent.com/').replace('/blob/', '/')
  assert.equal(source.raw_url, expectedRaw)
  const rawPolicy = source.policy_url.replace('https://github.com/', 'https://raw.githubusercontent.com/').replace('/blob/', '/')
  const [document, policy] = await Promise.all([getRaw(expectedRaw), getRaw(rawPolicy)])
  assert.equal(hash(document), source.file_sha256)
  assert.equal(hash(policy), source.policy_sha256)
  const excerpt = document.toString('utf8').split(/\r\n|[\n\r\u000b\u000c\u001c-\u001e\u0085\u2028\u2029]/)
    .slice(source.first_line - 1, source.last_line).join('\n')
  assert.equal(excerpt, source.excerpt)
  assert.equal(hash(excerpt), source.excerpt_sha256)
  for (const control of record.controls) {
    if (control.result === 'NOT_SHOWN') assert.equal(control.quotation, '')
    else assert.ok(control.quotation && excerpt.includes(control.quotation))
  }
}
