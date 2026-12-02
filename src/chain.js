import { createClient, isSuccessful } from 'genlayer-js'
import { studionet } from 'genlayer-js/chains'
import { TransactionHashVariant } from 'genlayer-js/types'
import { getAddress } from 'viem'

const readClient = createClient({ chain: studionet })
export const RPC = 'https://studio.genlayer.com/api'
export const EXPLORER = 'https://explorer-studio.genlayer.com'
const CHAIN_ID = '0xf22f'
export const ADDRESS = /^0x[\da-f]{40}$/i
export const HASH = /^0x[\da-f]{64}$/i
export const normalizeAddress = value => ADDRESS.test(value ?? '') ? getAddress(value) : ''
const delay = ms => new Promise(resolve => setTimeout(resolve, ms))

export async function read(address, functionName, ...args) {
  const contract = normalizeAddress(address)
  if (!contract) throw new Error('A Studionet contract address is required.')
  return JSON.parse(await readClient.readContract({
    address: contract, functionName, args, transactionHashVariant: TransactionHashVariant.LATEST_FINAL,
  }))
}

export function getProvider() {
  if (!globalThis.ethereum?.request) throw new Error('Open StepScope in a browser with an EIP-1193 wallet such as MetaMask.')
  return globalThis.ethereum
}

export async function connect() {
  const [account] = await getProvider().request({ method: 'eth_requestAccounts' })
  if (!ADDRESS.test(account ?? '')) throw new Error('No wallet account was selected.')
  return account.toLowerCase()
}

async function switchNetwork(provider) {
  if ((await provider.request({ method: 'eth_chainId' })).toLowerCase() === CHAIN_ID) return
  try {
    await provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: CHAIN_ID }] })
  } catch (error) {
    if (Number(error.code ?? error.data?.originalError?.code) !== 4902) throw error
    await provider.request({ method: 'wallet_addEthereumChain', params: [{
      chainId: CHAIN_ID, chainName: 'GenLayer Studionet', rpcUrls: [RPC], blockExplorerUrls: [EXPLORER],
      nativeCurrency: { name: 'Test GEN', symbol: 'GEN', decimals: 18 },
    }] })
  }
  if ((await provider.request({ method: 'eth_chainId' })).toLowerCase() !== CHAIN_ID) {
    await provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: CHAIN_ID }] })
  }
  if ((await provider.request({ method: 'eth_chainId' })).toLowerCase() !== CHAIN_ID) {
    throw new Error('Select GenLayer Studionet in your wallet.')
  }
}

export async function write(address, account, functionName, args, onFees, provider = getProvider()) {
  const contract = normalizeAddress(address)
  if (!contract) throw new Error('A Studionet contract address is required.')
  await switchNetwork(provider)
  const [selected] = await provider.request({ method: 'eth_accounts' })
  if (selected?.toLowerCase() !== account) throw new Error('The selected wallet account changed.')
  const client = createClient({ chain: studionet, account, provider })
  const policy = await client.getCurrentFeePolicy()
  const tx = { address: contract, functionName, args, value: 0n, leaderOnly: false }
  const { distribution, feeValue } = await client.estimateTransactionFeesForWrite({
    ...tx, leaderTimeunitsAllocation: 100n, validatorTimeunitsAllocation: 200n,
    executionBudgetPerRound: policy.executionBudgetFloor * 10n,
    totalMessageFees: 0n, rotations: [1n],
  })
  onFees?.(feeValue)
  const hash = await client.writeContract({ ...tx, fees: { distribution, feeValue } })
  if (!HASH.test(hash)) throw new Error('The wallet returned an invalid transaction hash.')
  return hash
}

export async function observe(hash, onStatus) {
  if (!HASH.test(hash)) throw new Error('Invalid transaction hash.')
  const deadline = Date.now() + 120_000
  while (Date.now() < deadline) {
    let receipt
    try {
      receipt = await readClient.getTransaction({ hash })
    } catch {
      onStatus('Waiting for Studionet')
      await delay(4000)
      continue
    }
    const status = receipt.statusName || receipt.status || 'PENDING'
    onStatus(status)
    if (status === 'FINALIZED') {
      return { success: isSuccessful(receipt), execution: receipt.txExecutionResultName || status }
    }
    if (['CANCELED', 'UNDETERMINED'].includes(status)) return { success: false, execution: status }
    await delay(4000)
  }
  throw new Error('The transaction is still awaiting finality. Use Check status to continue.')
}
