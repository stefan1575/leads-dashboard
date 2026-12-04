// The one function that writes a client's setup: `clients`, `number_setup`,
// `recipients`, `global_recipients_off`, `domains`, `jobs_systems` and
// `setup_history`. Each change and its history are written together, in
// one transaction, with who made it, when, and the value before and after;
// a write that changes nothing writes no history. A write can name the value
// each part had when its editor started; a part that has changed since is
// not written over, and the write says what it is now. Lint fails any other code
// that writes those tables (see `setup-writes` in eslint.config.js).

import { and, eq, isNull, ne } from 'drizzle-orm'

import {
  changedFields,
  detailFields,
  domainFields,
  domainHistory,
  jobsFields,
  jobsHistory,
  keyText,
  numberFields,
  recipientFields,
  recipientHistory,
  recipientText,
  sameValue,
} from '#/domain/setup'
import { schema } from '#/server/db/database'
import type {
  BusinessDetails,
  Domain,
  JobsSystem,
  NumberSettings,
  Recipient,
  SetupHistoryField,
  SetupValue,
} from '#/domain/setup'
import type { Database } from '#/server/db/database'

export type SetupWrite =
  /** A new client, active, with nothing but its name. */
  | { kind: 'add'; name: string }
  /** Some of a client's business details. */
  | {
      kind: 'details'
      clientId: number
      details: Partial<BusinessDetails>
      /** What the editor saw of the details it changes, when it started. */
      expected?: Partial<BusinessDetails>
    }
  /** What is typed about one of a client's tracking numbers. */
  | {
      kind: 'number'
      clientId: number
      /** The call tracker's id for the number, and the number itself. */
      numberId: string
      number: string
      settings: Partial<NumberSettings>
      /** What the editor saw of the parts it changes, when it started. */
      expected?: Partial<NumberSettings>
    }

  /**
   * A new recipient, on: for a client, or, with no client, a Global one.
   * Refused when the list already has someone at that address.
   */
  | {
      kind: 'addRecipient'
      clientId: number | null
      recipient: Omit<Recipient, 'on'>
    }
  /** Some of a recipient's parts, switching them on or off among them. */
  | {
      kind: 'recipient'
      clientId: number | null
      recipientId: number
      recipient: Partial<Recipient>
      /** What the editor saw of the parts it changes, when it started. */
      expected: Partial<Recipient>
    }
  /** A recipient gone, if it is still what the editor saw. */
  | {
      kind: 'removeRecipient'
      clientId: number | null
      recipientId: number
      expected: Recipient
    }
  /** A Global recipient switched on or off for one client, and only it. */
  | { kind: 'globalOn'; clientId: number; recipientId: number; on: boolean }
  /** A new domain; refused when the client has it already. */
  | { kind: 'addDomain'; clientId: number; domain: Domain }
  | {
      kind: 'domain'
      clientId: number
      domainId: number
      domain: Partial<Domain>
      expected: Partial<Domain>
    }
  | {
      kind: 'removeDomain'
      clientId: number
      domainId: number
      expected: Domain
    }
  /** Which jobs system and how its jobs can be read. */
  | {
      kind: 'jobs'
      clientId: number
      jobs: Partial<JobsSystem>
      expected: Partial<JobsSystem>
    }
  /** The jobs system's key, set or replaced. Its History says only that it was. */
  | { kind: 'jobsKey'; clientId: number; key: string }

/**
 * What was written: whose setup (null for the Global recipients) and how many
 * parts changed, and the id of an item added; or, when a part changed since
 * its editor started, nothing, and what those parts are now; or, nothing,
 * and why; null when there is no such client, recipient or domain.
 */
export type Written =
  | { clientId: number | null; changed: number; added?: number }
  | {
      clientId: number | null
      /** The parts changed since, as History names them, and what each is now. */
      stale: Array<{ field: SetupHistoryField; now: SetupValue }>
      /** What every part of the details, number, recipient, domain or jobs system is now. */
      now: Readonly<Record<string, SetupValue>>
    }
  | { clientId: number | null; refused: string }
  | null

/**
 * The parts a write would change that have changed since its editor saw
 * them. A part already set to what the write wants is not one of them.
 */
const staleParts = <TField extends string>(
  fields: ReadonlyArray<TField>,
  current: Readonly<Record<TField, SetupValue>>,
  wanted: Partial<Record<TField, SetupValue>>,
  expected: Partial<Record<TField, SetupValue>>,
): Array<TField> =>
  fields.filter((field) => {
    const want = wanted[field]
    const saw = expected[field]
    return (
      want !== undefined &&
      saw !== undefined &&
      !sameValue(current[field], want) &&
      !sameValue(current[field], saw)
    )
  })

/** The given parts of a version. */
const partsOf = <TField extends string>(
  fields: ReadonlyArray<TField>,
  version: Readonly<Record<TField, SetupValue>>,
): Record<string, SetupValue> =>
  Object.fromEntries(fields.map((field) => [field, version[field]]))

type HistoryRow = typeof schema.setupHistory.$inferInsert

export async function writeSetup(
  db: Database,
  { by, write }: { by: number | null; write: SetupWrite },
): Promise<Written> {
  const at = new Date()
  return db.transaction(async (tx): Promise<Written> => {
    const record = async (
      rows: ReadonlyArray<Omit<HistoryRow, 'at' | 'by'>>,
    ): Promise<void> => {
      if (rows.length > 0)
        await tx
          .insert(schema.setupHistory)
          .values(rows.map((row) => ({ ...row, at, by })))
    }

    switch (write.kind) {
      case 'add': {
        const [added] = await tx
          .insert(schema.clients)
          .values({ name: write.name, addedBy: by, addedAt: at })
          .returning({ id: schema.clients.id })
        if (added === undefined) throw new Error('the client was not added')
        await record([
          {
            clientId: added.id,
            field: 'added',
            before: null,
            after: write.name,
          },
        ])
        return { clientId: added.id, changed: 1 }
      }

      case 'details': {
        const [current] = await tx
          .select()
          .from(schema.clients)
          .where(eq(schema.clients.id, write.clientId))
          .for('update')
        if (current === undefined) return null
        const stale = staleParts(
          detailFields,
          current,
          write.details,
          write.expected ?? {},
        )
        if (stale.length > 0)
          return {
            clientId: write.clientId,
            stale: stale.map((field) => ({ field, now: current[field] })),
            now: partsOf(detailFields, current),
          }
        const after: BusinessDetails = { ...current, ...write.details }
        const changes = changedFields(detailFields, current, after)
        if (changes.length === 0)
          return { clientId: write.clientId, changed: 0 }
        await tx
          .update(schema.clients)
          .set(
            Object.fromEntries(
              changes.map(({ field }) => [field, after[field]]),
            ) satisfies Partial<Record<keyof BusinessDetails, SetupValue>>,
          )
          .where(eq(schema.clients.id, write.clientId))
        await record(
          changes.map((change) => ({ clientId: write.clientId, ...change })),
        )
        return { clientId: write.clientId, changed: changes.length }
      }

      case 'number': {
        const [client] = await tx
          .select({ id: schema.clients.id })
          .from(schema.clients)
          .where(eq(schema.clients.id, write.clientId))
          .for('update')
        if (client === undefined) return null
        const key = and(
          eq(schema.numberSetup.clientId, write.clientId),
          eq(schema.numberSetup.numberId, write.numberId),
        )
        const [current] = await tx.select().from(schema.numberSetup).where(key)
        const before: NumberSettings = current ?? {
          shownWhere: [],
          ringsTo: '',
        }
        const stale = staleParts(
          numberFields,
          before,
          write.settings,
          write.expected ?? {},
        )
        if (stale.length > 0)
          return {
            clientId: write.clientId,
            stale: stale.map((field) => ({ field, now: before[field] })),
            now: partsOf(numberFields, before),
          }
        const after: NumberSettings = {
          shownWhere: write.settings.shownWhere ?? before.shownWhere,
          ringsTo: write.settings.ringsTo ?? before.ringsTo,
        }
        const changes = changedFields(numberFields, before, after)
        if (changes.length === 0)
          return { clientId: write.clientId, changed: 0 }
        await tx
          .insert(schema.numberSetup)
          .values({
            clientId: write.clientId,
            numberId: write.numberId,
            ...after,
          })
          .onConflictDoUpdate({
            target: [schema.numberSetup.clientId, schema.numberSetup.numberId],
            set: after,
          })
        await record(
          changes.map((change) => ({
            clientId: write.clientId,
            numberId: write.numberId,
            number: write.number,
            ...change,
          })),
        )
        return { clientId: write.clientId, changed: changes.length }
      }

      case 'addRecipient': {
        if (!(await clientThere(write.clientId))) return null
        if (await addressTaken(write.clientId, write.recipient.address, null))
          return {
            clientId: write.clientId,
            refused: `${write.recipient.address} is on this list already`,
          }
        const [added] = await tx
          .insert(schema.recipients)
          .values({ clientId: write.clientId, ...write.recipient, on: true })
          .returning({ id: schema.recipients.id })
        if (added === undefined) throw new Error('the recipient was not added')
        await record([
          {
            clientId: write.clientId,
            field: 'recipientAdded',
            item: itemOf(write.recipient),
            before: null,
            after: recipientText(write.recipient),
          },
        ])
        return { clientId: write.clientId, changed: 1, added: added.id }
      }

      case 'recipient': {
        if (!(await clientThere(write.clientId))) return null
        const current = await recipientNow(write.clientId, write.recipientId)
        if (current === undefined) return null
        const edit = itemEdit(
          recipientFields,
          current,
          write.recipient,
          write.expected,
        )
        if ('stale' in edit)
          return {
            clientId: write.clientId,
            stale: edit.stale.map((field) => ({
              field: recipientHistory[field],
              now: current[field],
            })),
            now: edit.now,
          }
        if (edit.changes.length === 0)
          return { clientId: write.clientId, changed: 0 }
        if (
          edit.after.address !== current.address &&
          (await addressTaken(
            write.clientId,
            edit.after.address,
            write.recipientId,
          ))
        )
          return {
            clientId: write.clientId,
            refused: `${edit.after.address} is on this list already`,
          }
        await tx
          .update(schema.recipients)
          .set(edit.after)
          .where(eq(schema.recipients.id, write.recipientId))
        await record(
          edit.changes.map((change) => ({
            clientId: write.clientId,
            item: itemOf(current),
            ...change,
            field: recipientHistory[change.field],
          })),
        )
        return { clientId: write.clientId, changed: edit.changes.length }
      }

      case 'removeRecipient': {
        if (!(await clientThere(write.clientId))) return null
        const current = await recipientNow(write.clientId, write.recipientId)
        if (current === undefined) return null
        const stale = changedFields(recipientFields, write.expected, current)
        if (stale.length > 0)
          return {
            clientId: write.clientId,
            stale: stale.map(({ field, after }) => ({
              field: recipientHistory[field],
              now: after,
            })),
            now: partsOf(recipientFields, current),
          }
        await tx
          .delete(schema.globalRecipientsOff)
          .where(eq(schema.globalRecipientsOff.recipientId, write.recipientId))
        await tx
          .delete(schema.recipients)
          .where(eq(schema.recipients.id, write.recipientId))
        await record([
          {
            clientId: write.clientId,
            field: 'recipientRemoved',
            item: itemOf(current),
            before: recipientText(current),
            after: '',
          },
        ])
        return { clientId: write.clientId, changed: 1 }
      }

      case 'globalOn': {
        if (!(await clientThere(write.clientId))) return null
        const current = await recipientNow(null, write.recipientId)
        if (current === undefined) return null
        const key = and(
          eq(schema.globalRecipientsOff.clientId, write.clientId),
          eq(schema.globalRecipientsOff.recipientId, write.recipientId),
        )
        const [off] = await tx
          .select()
          .from(schema.globalRecipientsOff)
          .where(key)
        const wasOn = off === undefined
        if (wasOn === write.on) return { clientId: write.clientId, changed: 0 }
        if (write.on) await tx.delete(schema.globalRecipientsOff).where(key)
        else
          await tx.insert(schema.globalRecipientsOff).values({
            clientId: write.clientId,
            recipientId: write.recipientId,
          })
        await record([
          {
            clientId: write.clientId,
            field: 'globalOn',
            item: itemOf(current),
            before: wasOn,
            after: write.on,
          },
        ])
        return { clientId: write.clientId, changed: 1 }
      }

      case 'addDomain': {
        if (!(await clientThere(write.clientId))) return null
        if (await domainTaken(write.clientId, write.domain.name, null))
          return {
            clientId: write.clientId,
            refused: `This client has ${write.domain.name} already`,
          }
        const [added] = await tx
          .insert(schema.domains)
          .values({ clientId: write.clientId, ...write.domain })
          .returning({ id: schema.domains.id })
        if (added === undefined) throw new Error('the domain was not added')
        await record([
          {
            clientId: write.clientId,
            field: 'domainAdded',
            item: write.domain.name,
            before: null,
            after: domainText(write.domain),
          },
        ])
        return { clientId: write.clientId, changed: 1, added: added.id }
      }

      case 'domain': {
        if (!(await clientThere(write.clientId))) return null
        const current = await domainNow(write.clientId, write.domainId)
        if (current === undefined) return null
        const edit = itemEdit(
          domainFields,
          current,
          write.domain,
          write.expected,
        )
        if ('stale' in edit)
          return {
            clientId: write.clientId,
            stale: edit.stale.map((field) => ({
              field: domainHistory[field],
              now: current[field],
            })),
            now: edit.now,
          }
        if (edit.changes.length === 0)
          return { clientId: write.clientId, changed: 0 }
        if (
          edit.after.name !== current.name &&
          (await domainTaken(write.clientId, edit.after.name, write.domainId))
        )
          return {
            clientId: write.clientId,
            refused: `This client has ${edit.after.name} already`,
          }
        await tx
          .update(schema.domains)
          .set(edit.after)
          .where(eq(schema.domains.id, write.domainId))
        await record(
          edit.changes.map((change) => ({
            clientId: write.clientId,
            item: current.name,
            ...change,
            field: domainHistory[change.field],
          })),
        )
        return { clientId: write.clientId, changed: edit.changes.length }
      }

      case 'removeDomain': {
        if (!(await clientThere(write.clientId))) return null
        const current = await domainNow(write.clientId, write.domainId)
        if (current === undefined) return null
        const stale = changedFields(domainFields, write.expected, current)
        if (stale.length > 0)
          return {
            clientId: write.clientId,
            stale: stale.map(({ field, after }) => ({
              field: domainHistory[field],
              now: after,
            })),
            now: partsOf(domainFields, current),
          }
        await tx
          .delete(schema.domains)
          .where(eq(schema.domains.id, write.domainId))
        await record([
          {
            clientId: write.clientId,
            field: 'domainRemoved',
            item: current.name,
            before: domainText(current),
            after: '',
          },
        ])
        return { clientId: write.clientId, changed: 1 }
      }

      case 'jobs': {
        if (!(await clientThere(write.clientId))) return null
        const current = await jobsNow(write.clientId)
        const edit = itemEdit(jobsFields, current, write.jobs, write.expected)
        if ('stale' in edit)
          return {
            clientId: write.clientId,
            stale: edit.stale.map((field) => ({
              field: jobsHistory[field],
              now: current[field],
            })),
            now: edit.now,
          }
        if (edit.changes.length === 0)
          return { clientId: write.clientId, changed: 0 }
        await tx
          .insert(schema.jobsSystems)
          .values({ clientId: write.clientId, ...edit.after })
          .onConflictDoUpdate({
            target: schema.jobsSystems.clientId,
            set: edit.after,
          })
        await record(
          edit.changes.map((change) => ({
            clientId: write.clientId,
            ...change,
            field: jobsHistory[change.field],
          })),
        )
        return { clientId: write.clientId, changed: edit.changes.length }
      }

      case 'jobsKey': {
        if (!(await clientThere(write.clientId))) return null
        const [current] = await tx
          .select({ key: schema.jobsSystems.key })
          .from(schema.jobsSystems)
          .where(eq(schema.jobsSystems.clientId, write.clientId))
        const hadKey = current?.key != null
        await tx
          .insert(schema.jobsSystems)
          .values({ clientId: write.clientId, key: write.key, keySetAt: at })
          .onConflictDoUpdate({
            target: schema.jobsSystems.clientId,
            set: { key: write.key, keySetAt: at },
          })
        // The key itself is never written to History, which pages show.
        await record([
          {
            clientId: write.clientId,
            field: 'jobsKey',
            before: hadKey ? keyText.kept : keyText.none,
            after: keyText.replaced,
          },
        ])
        return { clientId: write.clientId, changed: 1 }
      }
    }

    /**
     * Whether the client is there, locked so its setup's other writes wait
     * for this one. The Global recipients are always there; their writes
     * wait on each other by the lock on the row they change.
     */
    async function clientThere(clientId: number | null): Promise<boolean> {
      if (clientId === null) return true
      const [client] = await tx
        .select({ id: schema.clients.id })
        .from(schema.clients)
        .where(eq(schema.clients.id, clientId))
        .for('update')
      return client !== undefined
    }

    function ofList(clientId: number | null) {
      return clientId === null
        ? isNull(schema.recipients.clientId)
        : eq(schema.recipients.clientId, clientId)
    }

    /** A recipient of the client's list, or of the Global list, locked. */
    async function recipientNow(
      clientId: number | null,
      recipientId: number,
    ): Promise<Recipient | undefined> {
      const [row] = await tx
        .select({
          name: schema.recipients.name,
          channel: schema.recipients.channel,
          address: schema.recipients.address,
          kinds: schema.recipients.kinds,
          on: schema.recipients.on,
        })
        .from(schema.recipients)
        .where(and(ofList(clientId), eq(schema.recipients.id, recipientId)))
        .for('update')
      return row
    }

    async function addressTaken(
      clientId: number | null,
      address: string,
      except: number | null,
    ): Promise<boolean> {
      const [taken] = await tx
        .select({ id: schema.recipients.id })
        .from(schema.recipients)
        .where(
          and(
            ofList(clientId),
            eq(schema.recipients.address, address),
            except === null ? undefined : ne(schema.recipients.id, except),
          ),
        )
      return taken !== undefined
    }

    async function domainNow(
      clientId: number,
      domainId: number,
    ): Promise<Domain | undefined> {
      const [row] = await tx
        .select({
          name: schema.domains.name,
          role: schema.domains.role,
          owner: schema.domains.owner,
          dns: schema.domains.dns,
          mail: schema.domains.mail,
        })
        .from(schema.domains)
        .where(
          and(
            eq(schema.domains.clientId, clientId),
            eq(schema.domains.id, domainId),
          ),
        )
        .for('update')
      return row
    }

    async function domainTaken(
      clientId: number,
      name: string,
      except: number | null,
    ): Promise<boolean> {
      const [taken] = await tx
        .select({ id: schema.domains.id })
        .from(schema.domains)
        .where(
          and(
            eq(schema.domains.clientId, clientId),
            eq(schema.domains.name, name),
            except === null ? undefined : ne(schema.domains.id, except),
          ),
        )
      return taken !== undefined
    }

    async function jobsNow(clientId: number): Promise<JobsSystem> {
      const [row] = await tx
        .select({
          system: schema.jobsSystems.system,
          access: schema.jobsSystems.access,
        })
        .from(schema.jobsSystems)
        .where(eq(schema.jobsSystems.clientId, clientId))
      return row ?? { system: '', access: '' }
    }
  })
}

/** Which recipient a line of History is about. */
const itemOf = (recipient: { name: string; address: string }): string =>
  `${recipient.name} (${recipient.address})`

const domainText = (domain: Domain): string =>
  [domain.role, domain.owner, domain.dns, domain.mail]
    .filter((part) => part !== '')
    .join(', ')

/**
 * An edit of some of an item's parts: the parts changed since its editor
 * started, and what they all are now; or what it is after, and each change.
 */
function itemEdit<
  TItem extends Record<TField, SetupValue>,
  TField extends keyof TItem & string,
>(
  fields: ReadonlyArray<TField>,
  current: TItem,
  wanted: Partial<TItem>,
  expected: Partial<TItem>,
):
  | { stale: Array<TField>; now: Record<string, SetupValue> }
  | {
      after: TItem
      changes: Array<{ field: TField; before: SetupValue; after: SetupValue }>
    } {
  const stale = staleParts(fields, current, wanted, expected)
  if (stale.length > 0) return { stale, now: partsOf(fields, current) }
  const after: TItem = { ...current, ...wanted }
  return { after, changes: changedFields(fields, current, after) }
}
