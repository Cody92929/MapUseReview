export function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']'
  if (value !== null && typeof value === 'object') {
    return '{' + Object.keys(value).sort().map(key => canonical(key) + ':' + canonical(value[key])).join(',') + '}'
  }
  return JSON.stringify(value).replace(/[\u007f-\uffff]/g, char => '\\u' + char.charCodeAt(0).toString(16).padStart(4, '0'))
}

export async function digest(value) {
  const bytes = new TextEncoder().encode(canonical(value))
  const hash = await globalThis.crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(hash)].map(byte => byte.toString(16).padStart(2, '0')).join('')
}

export async function verifyDigest(record) {
  if (!record || typeof record !== 'object') throw new Error('The record was not found.')
  const { digest: saved, ...body } = record
  if (!/^[0-9a-f]{64}$/.test(saved ?? '') || await digest(body) !== saved) {
    throw new Error('The stored record fingerprint does not match.')
  }
  return record
}
