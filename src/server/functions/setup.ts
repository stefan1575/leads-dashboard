import { createServerFn } from '@tanstack/react-start'
import type {
  ClientDetails,
  ClientSetup,
  SetupChanges,
} from '../../domain/setup.ts'
import { systemClock } from '../../lib/clock.ts'
import { staffOnly } from '../guard.ts'
import { ClientRefused, changeSetup, readSetup } from '../setup.ts'
import type { Changed } from './clients.ts'
import { stringField } from './input.ts'

type Fields = Record<string, unknown>

function object(value: unknown, what: string): Fields {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    throw new Error(`${what} must be an object`)
  return value as Fields
}

function texts(value: unknown, what: string): string[] {
  if (!Array.isArray(value)) throw new Error(`${what} must be a list of text`)
  const entries: unknown[] = value
  return entries.map((each) => textOf(each, what))
}

function textOf(value: unknown, what: string): string {
  if (typeof value !== 'string') throw new Error(`${what} must be text`)
  return value
}

/** The changes a browser asked for, in their exact shape, or a refusal. */
function setupChanges(value: unknown): SetupChanges {
  const given = object(value, 'changes')
  const changes: SetupChanges = {}
  if (given['details'] !== undefined) {
    const fields = object(given['details'], 'details')
    const details: Partial<ClientDetails> = {}
    if (fields['name'] !== undefined)
      details.name = textOf(fields['name'], 'name')
    if (fields['trade'] !== undefined)
      details.trade = textOf(fields['trade'], 'trade')
    if (fields['serviceArea'] !== undefined)
      details.serviceArea = textOf(fields['serviceArea'], 'serviceArea')
    if (fields['ownerName'] !== undefined)
      details.ownerName = textOf(fields['ownerName'], 'ownerName')
    if (fields['sites'] !== undefined)
      details.sites = texts(fields['sites'], 'sites')
    if (fields['active'] !== undefined) {
      if (typeof fields['active'] !== 'boolean')
        throw new Error('active must be true or false')
      details.active = fields['active']
    }
    changes.details = details
  }
  if (given['numbers'] !== undefined) {
    const numbers: unknown = given['numbers']
    if (!Array.isArray(numbers)) throw new Error('numbers must be a list')
    changes.numbers = numbers.map((each: unknown) => {
      const fields = object(each, 'a number')
      return {
        connectionId: stringField(fields, 'connectionId'),
        number: stringField(fields, 'number'),
        ...(fields['shownWhere'] === undefined
          ? {}
          : { shownWhere: texts(fields['shownWhere'], 'shownWhere') }),
        ...(fields['ringsTo'] === undefined
          ? {}
          : { ringsTo: textOf(fields['ringsTo'], 'ringsTo') }),
      }
    })
  }
  return changes
}

/** A client's setup: its details, its numbers, and its history. Null for no client of the agency. */
export const readClientSetup = createServerFn({ method: 'GET' })
  .middleware([staffOnly])
  .validator((data: unknown) => ({ clientId: stringField(data, 'clientId') }))
  .handler(({ context, data }): Promise<ClientSetup | null> =>
    readSetup(context.db, data.clientId),
  )

/** Changes a client's details or what is typed about its numbers; each change goes into its history. */
export const changeClientSetup = createServerFn({ method: 'POST' })
  .middleware([staffOnly])
  .validator((data: unknown) => ({
    clientId: stringField(data, 'clientId'),
    changes: setupChanges(object(data, 'the request')['changes']),
  }))
  .handler(async ({ context, data }): Promise<Changed> => {
    try {
      await changeSetup(
        context.db,
        data.clientId,
        data.changes,
        systemClock.now(),
      )
      return { done: true }
    } catch (error) {
      if (error instanceof ClientRefused)
        return { done: false, refusedBecause: error.message }
      throw error
    }
  })
