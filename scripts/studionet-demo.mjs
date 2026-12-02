import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createClient, isSuccessful } from 'genlayer-js'
import { studionet } from 'genlayer-js/chains'
import { TransactionHashVariant } from 'genlayer-js/types'
import { getAddress, isAddress } from 'viem'
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'
import { canonical } from '../src/integrity.js'
import { name, sourceFile, runDemo } from './demo-plan.mjs'

const endpoint = 'https://studio.genlayer.com/api'
const explorer = 'https://explorer-studio.genlayer.com'
const output = resolve(process.argv[2] || 'local-deployment')
mkdirSync(output, { recursive: true, mode: 0o700 })
const keyPath = resolve(output, 'wallet.private.json')
if (!existsSync(keyPath)) writeFileSync(keyPath, JSON.stringify({ key: generatePrivateKey() }), { mode: 0o600, flag: 'wx' })
const account = privateKeyToAccount(JSON.parse(readFileSync(keyPath)).key)
const client = createClient({ chain: studionet, account })
const source = readFileSync(new URL('../contracts/' + sourceFile, import.meta.url))
const sha = value => createHash('sha256').update(value).digest('hex')
const proofPath = resolve(output, 'studionet.json')
const report = existsSync(proofPath) ? JSON.parse(readFileSync(proofPath)) : {
  project: name, network: 'Studionet', chain_id: 61999, rpc: endpoint,
  deployment_method: 'GenLayer Studio hosted RPC (GenLayerJS)',
  author: account.address.toLowerCase(), source_sha256: sha(source),
  transactions: {}, reviews: [], briefs: [],
}
assert.equal(report.author, account.address.toLowerCase())
assert.equal(report.source_sha256, sha(source), 'Use a fresh output directory after changing the contract.')
const save = () => {
  const temporary = proofPath + '.tmp'
  writeFileSync(temporary, JSON.stringify(report, null, 2) + '\n')
  renameSync(temporary, proofPath)
}

let requestId = 0
async function rpc(method, params = []) {
  const response = await fetch(endpoint, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: ++requestId, method, params }),
    signal: AbortSignal.timeout(25000),
  })
  if (!response.ok) throw new Error(`RPC returned HTTP ${response.status}`)
  const data = await response.json()
  if (data.error) throw new Error(data.error.message)
  return data.result
}

assert.equal(Number(BigInt(await rpc('eth_chainId'))), 61999)
if (BigInt(await rpc('eth_getBalance', [account.address, 'latest'])) < 2n * 10n ** 18n) {
  await rpc('sim_fundAccount', [account.address, '0x' + (20n * 10n ** 18n).toString(16)])
}
const policy = await client.getCurrentFeePolicy()
const budget = {
  leaderTimeunitsAllocation: 100n, validatorTimeunitsAllocation: 200n,
  executionBudgetPerRound: policy.executionBudgetFloor * 10n,
  totalMessageFees: 0n, rotations: [1n],
}
const fees = ({ distribution, feeValue }) => ({ distribution, feeValue })

async function transact(label, submit) {
  let tx = report.transactions[label]
  if (!tx) {
    const hash = await submit()
    tx = report.transactions[label] = { hash, status: 'SUBMITTED', explorer_url: `${explorer}/tx/${hash}` }
    save()
    console.log(label, tx.status, hash)
  }
  if (tx.status === 'FINALIZED') {
    assert.equal(tx.execution, 'FINISHED_WITH_RETURN', label + ' failed')
    return tx
  }
  const deadline = Date.now() + 12 * 60_000
  while (Date.now() < deadline) {
    let receipt
    try {
      receipt = await client.getTransaction({ hash: tx.hash })
    } catch (error) {
      console.log(label, 'waiting for RPC', error.shortMessage || error.message)
      await new Promise(resolve => setTimeout(resolve, 4000))
      continue
    }
    const status = receipt.statusName || receipt.status
    if (status !== tx.status || status === 'FINALIZED') {
      tx.status = status
      tx.execution = receipt.txExecutionResultName
      tx.contract_address = receipt.to_address || receipt.recipient
      save()
      console.log(label, status, tx.execution || '')
    }
    if (status === 'FINALIZED') {
      assert.ok(isSuccessful(receipt), `${label} failed (${tx.execution})`)
      return tx
    }
    assert.ok(!['CANCELED', 'UNDETERMINED'].includes(status), `${label} ended with ${status}`)
    await new Promise(resolve => setTimeout(resolve, 4000))
  }
  throw new Error(`Still waiting for ${label}. Re-run with the same directory to resume.`)
}

const deployment = await transact('deployment', async () => {
  const estimate = await client.estimateTransactionFees(budget)
  console.log('Deployment fee deposit (wei)', estimate.feeValue.toString())
  return client.deployContract({ code: new Uint8Array(source), args: [], leaderOnly: false, fees: fees(estimate) })
})
const address = getAddress(deployment.contract_address)
assert.ok(isAddress(address))
let deployedCode = await client.getContractCode(address)
if (typeof deployedCode === 'string') {
  if (deployedCode.startsWith('0x')) deployedCode = Buffer.from(deployedCode.slice(2), 'hex')
  else if (deployedCode.startsWith('#')) deployedCode = Buffer.from(deployedCode)
  else deployedCode = Buffer.from(deployedCode, 'base64')
}
assert.equal(sha(deployedCode), sha(source), 'Deployed code differs from this checkout.')
Object.assign(report, { contract_address: address, onchain_source_sha256: sha(deployedCode),
  studio_url: `https://studio.genlayer.com/contracts?import-contract=${address}`,
  explorer_url: `${explorer}/address/${address}` })
save()
if (process.argv.includes('--deploy-only')) process.exit(0)

const read = async (functionName, ...args) => JSON.parse(await client.readContract({
  address, functionName, args, transactionHashVariant: TransactionHashVariant.LATEST_FINAL,
}))
const write = (label, functionName, args) => transact(label, async () => {
  const estimate = await client.estimateTransactionFeesForWrite({
    address, functionName, args, value: 0n, leaderOnly: false, ...budget,
  })
  console.log(label, 'fee deposit (wei)', estimate.feeValue.toString())
  return client.writeContract({ address, functionName, args, value: 0n, leaderOnly: false, fees: fees(estimate) })
})
assert.equal((await read('get_info')).name, name)
const remember = (group, record, label) => {
  assert.ok(record?.id)
  if (!report[group].some(existing => existing.id === record.id)) report[group].push(record)
  report.transactions[label].record_id = record.id
  save()
}
await runDemo({ write, read, author: report.author, remember, hash: value => sha(canonical(value)) })
