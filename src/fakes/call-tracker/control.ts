// Tells a running fake call tracker what to do: make an account, add a call or text, throw a switch.
// Tests and the `npm run fake` command use it; the app never does.
import type {
  AccountKeys,
  AddedCall,
  Breaks,
  NewAccount,
  NewCall,
  NewNumber,
  NewText,
  Text,
  TrackingNumber,
} from './types.ts'

async function call<T>(
  fake: string,
  method: string,
  path: string,
  body: unknown,
): Promise<T> {
  const response = await fetch(`${fake}${path}`, {
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  const answer: unknown = await response.json()
  if (!response.ok)
    throw new Error(
      `fake call tracker answered ${String(response.status)} to ${method} ${path}: ${JSON.stringify(answer)}`,
    )
  return answer as T
}

const accountPath = (apiKey: string): string =>
  `/control/accounts/${encodeURIComponent(apiKey)}`

export function createAccount(
  fake: string,
  account: NewAccount,
): Promise<AccountKeys> {
  return call(fake, 'POST', '/control/accounts', account)
}

/** Adds a finished call, and returns once its webhook has been sent. */
export function addCall(
  fake: string,
  apiKey: string,
  added: NewCall,
): Promise<AddedCall> {
  return call(fake, 'POST', `${accountPath(apiKey)}/calls`, added)
}

export async function addText(
  fake: string,
  apiKey: string,
  added: NewText,
): Promise<Text> {
  const answer = await call<{ text: Text }>(
    fake,
    'POST',
    `${accountPath(apiKey)}/texts`,
    added,
  )
  return answer.text
}

/** Adds a tracking number to one of the account's companies; nobody has called it yet. */
export async function addNumber(
  fake: string,
  apiKey: string,
  added: NewNumber,
): Promise<TrackingNumber> {
  const answer = await call<{ number: TrackingNumber }>(
    fake,
    'POST',
    `${accountPath(apiKey)}/numbers`,
    added,
  )
  return answer.number
}

/** Makes the API stop listing a call, as a call tracker does when it drops old history. */
export function forgetCall(
  fake: string,
  apiKey: string,
  callId: string,
): Promise<{ forgotten: string }> {
  return call(
    fake,
    'DELETE',
    `${accountPath(apiKey)}/calls/${encodeURIComponent(callId)}`,
    {},
  )
}

/** Throws or resets the switches named; the others stay as they are. */
export function setBreaks(
  fake: string,
  apiKey: string,
  breaks: Partial<Breaks>,
): Promise<Breaks> {
  return call(fake, 'PUT', `${accountPath(apiKey)}/breaks`, breaks)
}
