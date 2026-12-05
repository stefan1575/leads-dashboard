/** A server function's input, which comes from the browser: the string field `name` of it, or a refusal. */
export function stringField(data: unknown, name: string): string {
  const value: unknown =
    typeof data === 'object' && data !== null
      ? (data as Record<string, unknown>)[name]
      : undefined
  if (typeof value !== 'string') throw new Error(`${name} must be a string`)
  return value
}

function field(data: unknown, name: string): unknown {
  return typeof data === 'object' && data !== null
    ? (data as Record<string, unknown>)[name]
    : undefined
}

/** The boolean field `name` of a server function's input, or a refusal. */
export function booleanField(data: unknown, name: string): boolean {
  const value = field(data, name)
  if (typeof value !== 'boolean')
    throw new Error(`${name} must be true or false`)
  return value
}

/** The field `name` of a server function's input when it is a string or null, or a refusal. */
export function stringOrNullField(data: unknown, name: string): string | null {
  const value = field(data, name)
  if (value === null) return null
  if (typeof value !== 'string')
    throw new Error(`${name} must be a string or null`)
  return value
}

/** The number field `name` of a server function's input, or a refusal. */
export function numberField(data: unknown, name: string): number {
  const value = field(data, name)
  if (typeof value !== 'number') throw new Error(`${name} must be a number`)
  return value
}
