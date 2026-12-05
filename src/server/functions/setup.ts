import { createServerFn } from '@tanstack/react-start'
import {
  isDomainRole,
  isJobsAccess,
  isMessageKind,
} from '../../domain/setup.ts'
import type {
  ClientDetails,
  ClientSetup,
  DomainChange,
  DomainFields,
  GlobalSetup,
  RecipientChange,
  RecipientFields,
  SetupChanges,
} from '../../domain/setup.ts'
import { systemClock } from '../../lib/clock.ts'
import { staffOnly } from '../guard.ts'
import {
  ClientRefused,
  changeGlobalRecipients,
  changeSetup,
  readGlobalSetup,
  readSetup,
} from '../setup.ts'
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

function booleanOf(value: unknown, what: string): boolean {
  if (typeof value !== 'boolean')
    throw new Error(`${what} must be true or false`)
  return value
}

function listOf(value: unknown, what: string): unknown[] {
  if (!Array.isArray(value)) throw new Error(`${what} must be a list`)
  const entries: unknown[] = value
  return entries
}

/** Some of a recipient's fields, as a browser sent them. */
function recipientFields(value: unknown): Partial<RecipientFields> {
  const given = object(value, 'a recipient')
  const fields: Partial<RecipientFields> = {}
  if (given['name'] !== undefined) fields.name = textOf(given['name'], 'name')
  if (given['reachBy'] !== undefined) {
    const reachBy = textOf(given['reachBy'], 'reachBy')
    if (reachBy !== 'email' && reachBy !== 'text')
      throw new Error('reachBy must be email or text')
    fields.reachBy = reachBy
  }
  if (given['address'] !== undefined)
    fields.address = textOf(given['address'], 'address')
  if (given['kinds'] !== undefined)
    fields.kinds = texts(given['kinds'], 'kinds').map((kind) => {
      if (!isMessageKind(kind)) throw new Error(`no kind of message ${kind}`)
      return kind
    })
  if (given['enabled'] !== undefined)
    fields.enabled = booleanOf(given['enabled'], 'enabled')
  return fields
}

function whole<T>(
  fields: Partial<T>,
  keys: readonly (keyof T)[],
  what: string,
): T {
  for (const key of keys)
    if (fields[key] === undefined)
      throw new Error(`a new ${what} needs ${String(key)}`)
  return fields as T
}

/** Adding, removing or changing a recipient, as a browser asked. */
function recipientChanges(value: unknown): RecipientChange[] {
  return listOf(value, 'recipients').map((each) => {
    const given = object(each, 'a recipient’s change')
    if (given['add'] !== undefined)
      return {
        add: whole(
          recipientFields(given['add']),
          ['name', 'reachBy', 'address', 'kinds', 'enabled'],
          'recipient',
        ),
      }
    if (given['remove'] !== undefined)
      return { remove: textOf(given['remove'], 'remove') }
    return {
      id: stringField(given, 'id'),
      change: recipientFields(given['change']),
    }
  })
}

function domainFields(value: unknown): Partial<DomainFields> {
  const given = object(value, 'a domain')
  const fields: Partial<DomainFields> = {}
  if (given['name'] !== undefined) fields.name = textOf(given['name'], 'name')
  if (given['role'] !== undefined) {
    const role = textOf(given['role'], 'role')
    if (!isDomainRole(role)) throw new Error(`no domain role ${role}`)
    fields.role = role
  }
  if (given['owner'] !== undefined)
    fields.owner = textOf(given['owner'], 'owner')
  if (given['dns'] !== undefined) fields.dns = textOf(given['dns'], 'dns')
  if (given['mail'] !== undefined) fields.mail = textOf(given['mail'], 'mail')
  return fields
}

function domainChanges(value: unknown): DomainChange[] {
  return listOf(value, 'domains').map((each) => {
    const given = object(each, 'a domain’s change')
    if (given['add'] !== undefined)
      return {
        add: whole(
          domainFields(given['add']),
          ['name', 'role', 'owner', 'dns', 'mail'],
          'domain',
        ),
      }
    if (given['remove'] !== undefined)
      return { remove: textOf(given['remove'], 'remove') }
    return {
      id: stringField(given, 'id'),
      change: domainFields(given['change']),
    }
  })
}

function jobsChanges(value: unknown): NonNullable<SetupChanges['jobs']> {
  const given = object(value, 'jobs')
  const jobs: NonNullable<SetupChanges['jobs']> = {}
  if (given['system'] !== undefined)
    jobs.system = textOf(given['system'], 'system')
  if (given['access'] !== undefined) {
    const access = textOf(given['access'], 'access')
    if (!isJobsAccess(access)) throw new Error(`no jobs access ${access}`)
    jobs.access = access
  }
  if (given['key'] !== undefined) jobs.key = textOf(given['key'], 'key')
  return jobs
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
  if (given['recipients'] !== undefined)
    changes.recipients = recipientChanges(given['recipients'])
  if (given['globalRecipients'] !== undefined)
    changes.globalRecipients = listOf(
      given['globalRecipients'],
      'globalRecipients',
    ).map((each) => {
      const fields = object(each, 'a Global recipient')
      return {
        recipientId: stringField(fields, 'recipientId'),
        onForClient: booleanOf(fields['onForClient'], 'onForClient'),
      }
    })
  if (given['domains'] !== undefined)
    changes.domains = domainChanges(given['domains'])
  if (given['jobs'] !== undefined) changes.jobs = jobsChanges(given['jobs'])
  return changes
}

async function refusable(make: () => Promise<unknown>): Promise<Changed> {
  try {
    await make()
    return { done: true }
  } catch (error) {
    if (error instanceof ClientRefused)
      return { done: false, refusedBecause: error.message }
    throw error
  }
}

/** A client's setup: its details, its numbers, and its history. Null for no client of the agency. */
export const readClientSetup = createServerFn({ method: 'GET' })
  .middleware([staffOnly])
  .validator((data: unknown) => ({ clientId: stringField(data, 'clientId') }))
  .handler(({ context, data }): Promise<ClientSetup | null> =>
    readSetup(context.db, data.clientId),
  )

/** Changes any part of a client's setup; each change goes into its history. */
export const changeClientSetup = createServerFn({ method: 'POST' })
  .middleware([staffOnly])
  .validator((data: unknown) => ({
    clientId: stringField(data, 'clientId'),
    changes: setupChanges(object(data, 'the request')['changes']),
  }))
  .handler(({ context, data }): Promise<Changed> =>
    refusable(() =>
      changeSetup(context.db, data.clientId, data.changes, systemClock.now()),
    ),
  )

/** The agency's Global recipients, who get every client's messages, and the history of their changes. */
export const readGlobalRecipients = createServerFn({ method: 'GET' })
  .middleware([staffOnly])
  .handler(({ context }): Promise<GlobalSetup> => readGlobalSetup(context.db))

/** Adds, changes, switches off or removes Global recipients; each change goes into their history. */
export const changeGlobalRecipient = createServerFn({ method: 'POST' })
  .middleware([staffOnly])
  .validator((data: unknown) => ({
    recipients: recipientChanges(object(data, 'the request')['recipients']),
  }))
  .handler(({ context, data }): Promise<Changed> =>
    refusable(() =>
      changeGlobalRecipients(context.db, data.recipients, systemClock.now()),
    ),
  )
