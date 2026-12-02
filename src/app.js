import '@fontsource-variable/inter'
import '@fontsource-variable/space-grotesk'
import './style.css'
import proof from '../verification/studionet.json'
import { canonical, digest, verifyDigest } from './integrity.js'
import { createSession, el, escapeHTML as e, external, isId, saveJSON, short } from './ui.js'

const POLICY = 'mapuse/public-services/2'
const titles = { tiles: 'Standard raster tiles', nominatim: 'Public Nominatim' }
const verdicts = {
  NEEDS_DETAIL: ['Needs more evidence', 'The selected lines leave one or more controls undocumented.', 'caution'],
  CONFLICT: ['Documented conflict', 'The excerpt describes behavior that conflicts with a selected control.', 'danger'],
  DOCUMENTED: ['Controls evidenced', 'The selected lines show evidence for all three controls.', 'neutral'],
}
const labels = { EVIDENCED: ['Evidenced', 'neutral'], NOT_SHOWN: ['Not shown', 'caution'], CONFLICT: ['Conflict', 'danger'] }
const verdictFor = value => Object.hasOwn(verdicts, value) ? verdicts[value] : verdicts.NEEDS_DETAIL
const session = createSession(proof, async ({id}) => {
  show(await session.read('get_report', id))
  try { await loadRecent() } catch {}
})
const seeds = session.bundled ? proof.reviews : []
const cache = new Map(seeds.map(report => [report.id, report]))
let selected

function repoName(url) {
  return url.split('/').slice(3, 5).join('/')
}

function renderList(records) {
  const container = el('review-list')
  container.replaceChildren()
  for (const record of records) {
    const evidence = record.evidence ?? record
    const button = document.createElement('button')
    const title = document.createElement('strong')
    const description = document.createElement('span')
    button.type = 'button'
    button.className = 'row'
    button.dataset.report = record.id
    button.setAttribute('aria-pressed', String(record.id === selected?.id))
    title.textContent = repoName(evidence.permalink)
    description.textContent = (titles[record.service] ?? record.service) + ' · Lines ' + evidence.first_line + '–' + evidence.last_line
    button.append(title, description)
    container.append(button)
  }
  if (!container.firstChild) container.textContent = 'No reviews have been recorded.'
}

function show(record) {
  if (!record || record.schema !== 'mapuse/report/1') throw new Error('No finalized report was found for this ID.')
  selected = record
  cache.set(record.id, record)
  const source = record.evidence
  const [label, detail, tone] = verdictFor(record.verdict)
  const receipt = session.bundled && Object.values(proof.transactions).find(tx => tx.record_id === record.id)
  const lines = source.permalink + '#L' + source.first_line + '-L' + source.last_line
  el('result').innerHTML = `
    <div class="record-meta"><span>${e(titles[record.service] ?? record.service)}</span><span>Lines ${e(source.first_line)}–${e(source.last_line)}</span></div>
    <h3 class="record-title">${e(repoName(source.permalink))}</h3>
    <div class="verdict ${tone}"><strong>${label}</strong><p>${detail}</p></div>
    <ul class="control-list">${record.controls.map(control => {
      const [name, state] = Object.hasOwn(labels, control.result) ? labels[control.result] : labels.NOT_SHOWN
      return `<li><div><span>${e(control.title)}</span>${control.quotation ? `<blockquote>${e(control.quotation)}</blockquote>` : ''}</div><strong class="${state}">${name}</strong></li>`
    }).join('')}</ul>
    <details class="source"><summary>Reviewed source lines</summary><pre><code>${e(source.excerpt)}</code></pre>
      <div class="actions">${external(lines, 'File permalink')} ${external(source.policy_url, 'Pinned OSM policy')}</div>
      <p class="small fingerprint" title="${e(source.file_sha256)}">File SHA-256 ${e(short(source.file_sha256))}</p></details>
    <div class="actions report-actions"><button class="button primary" type="button" data-action="verify">Verify report and sources</button>
      <button class="button quiet" type="button" data-action="export">Export report</button>
      ${receipt ? external(receipt.explorer_url, 'Finalized receipt') : ''}</div>
    <p class="small fingerprint" title="${e(record.id)}">Report ${e(short(record.id))}</p>`
  el('report-id').value = record.id
  for (const button of el('review-list').querySelectorAll('[data-report]')) {
    button.setAttribute('aria-pressed', String(button.dataset.report === record.id))
  }
}

async function loadRecent() {
  renderList(await session.read('list_reports', 12))
}

async function bytesHash(bytes) {
  const hash = await crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(hash)].map(byte => byte.toString(16).padStart(2, '0')).join('')
}

const filePattern = /^https:\/\/github\.com\/([A-Za-z0-9][A-Za-z0-9-]{0,38})\/([A-Za-z0-9_.-]{1,100})\/blob\/([a-f0-9]{40})\/([A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+){0,24})$/
function rawPermalink(url) {
  const match = filePattern.exec(url)
  if (!match || url.length > 420 || ['.', '..'].includes(match[2]) || match[4].split('/').some(part => ['.', '..'].includes(part))) {
    throw new Error('Use a public GitHub file permalink with a full lowercase commit SHA.')
  }
  return 'https://raw.githubusercontent.com/' + match.slice(1).join('/')
}

async function verifySources(record) {
  const final = await verifyDigest(await session.read('get_report', record.id))
  if (canonical(final) !== canonical(record) || await digest(final.evidence) !== final.evidence_sha256) {
    throw new Error('The source evidence does not match the finalized report.')
  }
  const source = final.evidence
  const policy = source.policy_url
  if (!/^https:\/\/github\.com\/openstreetmap\/owg-website\/blob\/[a-f0-9]{40}\/policies\/(?:tiles|nominatim)\.md$/.test(policy)) {
    throw new Error('The record does not reference a supported OSMF policy.')
  }
  async function getBytes(url) {
    const res = await fetch(rawPermalink(url), { signal: AbortSignal.timeout(15000) })
    if (!res.ok) throw new Error('GitHub did not return the pinned source.')
    return res.arrayBuffer()
  }
  const [file, publishedPolicy] = await Promise.all([getBytes(source.permalink), getBytes(policy)])
  const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(file)
  const excerpt = text.split(/\r\n|[\n\r\u000b\u000c\u001c-\u001e\u0085\u2028\u2029]/).slice(source.first_line - 1, source.last_line).join('\n')
  if (await bytesHash(file) !== source.file_sha256 || await bytesHash(publishedPolicy) !== source.policy_sha256 ||
      excerpt !== source.excerpt || await bytesHash(new TextEncoder().encode(excerpt)) !== source.excerpt_sha256) {
    throw new Error('The fetched document or policy differs from its recorded fingerprint.')
  }
}

el('review-list').addEventListener('click', event => {
  const id = event.target.closest('[data-report]')?.dataset.report
  if (isId(id)) session.run(async () => show(cache.get(id) || await session.read('get_report', id)))
})
el('refresh').addEventListener('click', () => session.run(loadRecent))
el('lookup-form').addEventListener('submit', event => {
  event.preventDefault()
  const id = el('report-id').value.trim().toLowerCase()
  session.run(async () => {
    if (!isId(id)) throw new Error('Enter a 64-character report ID.')
    show(await session.read('get_report', id))
  })
})
el('permalink').addEventListener('change', () => {
  const input = el('permalink')
  const lineAnchor = /#L(\d+)(?:-L(\d+))?$/.exec(input.value.trim())
  if (!lineAnchor) return
  el('first').value = lineAnchor[1]
  el('last').value = lineAnchor[2] ?? lineAnchor[1]
  input.value = input.value.trim().slice(0, lineAnchor.index)
})
el('review-form').addEventListener('submit', event => {
  event.preventDefault()
  const service = el('service').value
  const permalink = el('permalink').value.trim().replace(/#L\d+(?:-L\d+)?$/, '')
  const first = Number(el('first').value)
  const last = Number(el('last').value)
  session.run(async () => {
    rawPermalink(permalink)
    if (!Object.hasOwn(titles, service) || !Number.isInteger(first) || !Number.isInteger(last) ||
        first < 1 || last > 5000 || last < first || last - first >= 40) {
      throw new Error('Choose a supported service and up to 40 lines within lines 1–5000.')
    }
    const args = [service, permalink, first, last]
    await session.transact(async () => ({ kind: 'review', method: 'review_integration', args, id: await digest([POLICY, ...args]) }))
  })
})
el('result').addEventListener('click', event => {
  const action = event.target.closest('[data-action]')?.dataset.action
  if (!action || !selected) return
  const record = selected
  if (action === 'export') saveJSON({ contract: session.address, chain_id: 61999, report: record }, 'mapuse-' + record.id + '.json')
  if (action === 'verify') session.run(async () => {
    await verifySources(record)
    session.message('The report, source lines and OSM policy match their recorded fingerprints.', 'success')
  })
})
renderList(seeds)
if (seeds.length) show(seeds[0])
else if (session.address) session.run(loadRecent)
const linked = new URLSearchParams(location.search).get('report')
if (isId(linked) && session.address) session.run(async () => show(await session.read('get_report', linked)))
