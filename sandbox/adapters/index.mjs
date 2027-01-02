import { AdapterError, assertAdapterContract } from './contract.mjs'
import {
  createLocalDockerAdapter,
  localDockerAdapter,
} from './local-docker.mjs'
import { createCoderAdapter, coderAdapter } from './coder.mjs'

const ADAPTERS = new Map([
  ['local-docker', localDockerAdapter],
  ['coder', coderAdapter],
])

export function listAdapters() {
  return [...ADAPTERS.keys()].sort()
}

export function registerAdapter(name, adapter) {
  if (!name || typeof name !== 'string') {
    throw new AdapterError('Adapter name must be a non-empty string')
  }
  ADAPTERS.set(name, assertAdapterContract(adapter, name))
  return adapter
}

export function getAdapter(name) {
  const key = String(name || '').trim().toLowerCase()
  const adapter = ADAPTERS.get(key)
  if (!adapter) {
    throw new AdapterError(
      `Unknown sandbox adapter "${name}". Available adapters: ${listAdapters().join(', ')}`
    )
  }
  return adapter
}

export {
  AdapterError,
  assertAdapterContract,
  coderAdapter,
  createCoderAdapter,
  createLocalDockerAdapter,
  localDockerAdapter,
}
