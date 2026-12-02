import { EXPLORER, HASH, connect, normalizeAddress, observe, read, write } from './chain.js'

export const el = id => document.getElementById(id)
export const escapeHTML = input => String(input ?? '').replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[character])
export const short = value => value ? value.slice(0, 8) + '…' + value.slice(-6) : ''
export const isId = value => /^[0-9a-f]{64}$/.test(value ?? '')
export const byteSize = value => new TextEncoder().encode(value).length

export function saveJSON(record, name) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([JSON.stringify(record, null, 2) + '\n'], { type: 'application/json' }))
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

export function createSession(proof, finalAction, validateReference = isId) {
  const configured = new URLSearchParams(location.search).get('contract')
  const address = normalizeAddress(configured || proof.contract_address)
  const bundled = Boolean(address && address === normalizeAddress(proof.contract_address))
  const key = proof.project.toLowerCase() + '-pending'
  let pending
  let account
  let busy = false
  try {
    const saved = JSON.parse(localStorage.getItem(key))
    if (saved?.address === address && HASH.test(saved.hash) && validateReference(saved.id) && saved.kind === 'review') pending = saved
  } catch {}

  const message = (text, status = 'info') => {
    const bar = el('message')
    bar.hidden = !text
    bar.textContent = text
    bar.dataset.status = status
  }
  const run = fn => {
    message('')
    Promise.resolve().then(fn).catch(error => message(error.shortMessage || error.message, 'error'))
  }
  const network = el('network')
  if (address) {
    const link = document.createElement('a')
    link.href = EXPLORER + '/address/' + address
    link.target = '_blank'
    link.rel = 'noreferrer'
    link.title = address
    link.textContent = short(address)
    network.append(' · ', link)
  }
  const getAccount = async () => {
    if (!account) account = await connect()
    el('wallet').textContent = short(account)
    el('wallet').title = account
    return account
  }
  el('wallet').addEventListener('click', () => run(getAccount))
  globalThis.ethereum?.on?.('accountsChanged', accounts => {
    account = normalizeAddress(accounts?.[0]).toLowerCase() || undefined
    el('wallet').textContent = account ? short(account) : 'Connect wallet'
    el('wallet').title = account || ''
  })
  const update = () => {
    el('pending').hidden = !pending
    el('check-status').disabled = busy
    for (const button of document.querySelectorAll('[data-write]')) {
      button.disabled = !address || busy || Boolean(pending)
    }
    if (pending) el('tx-link').href = EXPLORER + '/tx/' + pending.hash
  }
  const persist = value => {
    pending = value
    try {
      if (pending) localStorage.setItem(key, JSON.stringify(pending))
      else localStorage.removeItem(key)
    } catch {}
    update()
  }
  const wait = async () => {
    if (!pending) return
    const transaction = pending
    const result = await observe(transaction.hash, status => message('Studionet · ' + status))
    persist(null)
    if (!result.success) throw new Error('Execution ended with ' + result.execution + '.')
    await finalAction(transaction)
    message('Finalized on Studionet.', 'success')
  }
  const transact = async prepare => {
    if (!address) throw new Error('Connect this app to a deployed Studionet contract.')
    if (busy || pending) throw new Error('Finish checking the current transaction first.')
    busy = true
    update()
    try {
      const sender = await getAccount()
      const request = await prepare(sender)
      const hash = await write(address, sender, request.method, request.args,
        fee => message('Approve the test GEN deposit of ' + fee.toLocaleString() + ' wei in your wallet.'))
      persist({ hash, id: request.id, kind: request.kind, address })
      await wait()
    } finally {
      busy = false
      update()
    }
  }
  el('check-status').addEventListener('click', () => run(async () => {
    if (busy) return
    busy = true
    update()
    try { await wait() } finally { busy = false; update() }
  }))
  update()
  return { address, bundled, message, run, transact, read: (method, ...args) => read(address, method, ...args) }
}

export function external(url, label) {
  try {
    if (new URL(url).protocol !== 'https:') return escapeHTML(label)
  } catch {
    return escapeHTML(label)
  }
  return `<a href="${escapeHTML(url)}" target="_blank" rel="noreferrer">${escapeHTML(label)}</a>`
}
