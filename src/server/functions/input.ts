/** A server function's input, which comes from the browser: the string field `name` of it, or a refusal. */
export function stringField(data: unknown, name: string): string {
  const value: unknown =
    typeof data === 'object' && data !== null
      ? (data as Record<string, unknown>)[name]
      : undefined
  if (typeof value !== 'string') throw new Error(`${name} must be a string`)
  return value
}
