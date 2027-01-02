export const ADAPTER_METHODS = ['provision', 'exec', 'status', 'stop', 'destroy']

export class AdapterError extends Error {
  constructor(message) {
    super(message)
    this.name = 'AdapterError'
  }
}

export function assertAdapterContract(adapter, name = 'adapter') {
  if (!adapter || typeof adapter !== 'object') {
    throw new AdapterError(`${name} is not an adapter object`)
  }
  for (const method of ADAPTER_METHODS) {
    if (typeof adapter[method] !== 'function') {
      throw new AdapterError(`${name} is missing required adapter method: ${method}`)
    }
  }
  return adapter
}
