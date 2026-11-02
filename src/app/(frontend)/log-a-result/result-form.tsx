'use client'

import { useActionState, useState } from 'react'

import { sendResult, type SendState } from './actions'

type Props = { sports: { slug: string; name: string }[]; stamp: string; today: string }

// A fresh select per send: a newly mounted select marks its default option, so the form reset keeps the sent sport.
const sendIds = new WeakMap<SendState, number>()
let sendCount = 0
const sendKey = (s: SendState) => {
  if (!sendIds.has(s)) sendIds.set(s, ++sendCount)
  return sendIds.get(s)
}

const initial: SendState = { ok: false, errors: {}, values: {} }

export function ResultForm({ sports, stamp, today }: Props) {
  const [state, action, pending] = useActionState(sendResult, initial)
  const v = state.values
  // Extra empty rows belong to one render of the result; a new send starts from the sent rows.
  const [added, setAdded] = useState({ after: state, n: 0 })
  const extra = added.after === state ? added.n : 0
  // React resets the form after each send, so the rows come from the last sent values.
  const sent = Array.isArray(v.player) && v.player.length >= 2 ? v.player : ['', '']
  const players = [...sent, ...Array<string>(extra).fill('')]
  const e = state.errors
  if (state.ok)
    return (
      <div className="flag" role="status">
        <p><strong>Thanks. Your result is waiting for a check.</strong> It is not published. A moderator checks it against the source first, and nothing goes on the site automatically. [REVIEW TIME TBC]</p>
        {/* A full reload on purpose, so the new form gets a fresh signed stamp. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <p><a href="/log-a-result">Log another result</a></p>
      </div>
    )
  const err = (k: keyof typeof e) => (e[k] ? <span className="field-error" id={`${k}-err`}>{e[k]}</span> : null)
  return (
    <form action={action} className="intake-form" noValidate>
      {e.form ? <p className="flag" role="alert">{e.form}</p> : null}
      <input type="hidden" name="stamp" value={stamp} />
      <div className="hp" aria-hidden="true">
        <label>Website<input type="text" name="website" tabIndex={-1} autoComplete="off" /></label>
      </div>
      <label>Sport
        <select key={sendKey(state)} name="category" defaultValue={String(v.category ?? '')} required aria-describedby="category-err">
          <option value="">Choose…</option>
          {sports.map((s) => <option key={s.slug} value={s.slug}>{s.name}</option>)}
        </select>
      </label>
      {err('category')}
      <label>Event<input name="eventName" defaultValue={String(v.eventName ?? '')} maxLength={120} required placeholder="e.g. Shanghai Masters final" /></label>
      {err('eventName')}
      <label>Date<input type="date" name="eventDate" defaultValue={String(v.eventDate ?? '')} max={today} min="2000-01-01" required /></label>
      {err('eventDate')}
      <fieldset>
        <legend>Players or teams</legend>
        {players.map((p, i) => (
          <input key={i} name="player" defaultValue={p} maxLength={80} aria-label={`Player ${i + 1}`} placeholder={`Player ${i + 1}`} />
        ))}
        {players.length < 12 ? <button type="button" className="link-button" onClick={() => setAdded({ after: state, n: extra + 1 })}>Add another player</button> : null}
      </fieldset>
      {err('players')}
      <label>Score or finishing order<input name="score" defaultValue={String(v.score ?? '')} maxLength={60} required placeholder="e.g. 10–7" /></label>
      {err('score')}
      <label>Source link (required)<input type="url" name="sourceUrl" defaultValue={String(v.sourceUrl ?? '')} required placeholder="https://…" /></label>
      {err('sourceUrl')}
      <label>Your name, for credit<input name="contributorName" defaultValue={String(v.contributorName ?? '')} maxLength={40} required /></label>
      {err('contributorName')}
      <label>Your email (never shown)<input type="email" name="contributorEmail" defaultValue={String(v.contributorEmail ?? '')} maxLength={120} required /></label>
      {err('contributorEmail')}
      <label className="check"><input type="checkbox" name="creditConsent" value="yes" defaultChecked={v.creditConsent === 'yes'} /> Credit me by this name on the contributors page (optional)</label>
      <label className="check"><input type="checkbox" name="adultConfirmed" value="yes" defaultChecked={v.adultConfirmed === 'yes'} required /> I am 18 or over</label>
      {err('adultConfirmed')}
      {state.near?.length ? (
        <div className="flag" role="alert">
          <p><strong>Is this the same as {state.near.length === 1 ? 'this' : 'one of these'}?</strong></p>
          <ul>{state.near.map((n) => <li key={n}>{n}</li>)}</ul>
          <label className="check"><input type="checkbox" name="notDuplicate" value="yes" /> No, mine is a different result. Send it for checking.</label>
        </div>
      ) : null}
      <p className="meta">[PRIVACY WORDING TBC, Damon]</p>
      <button type="submit" className="button" disabled={pending}>{pending ? 'Sending…' : 'Send for checking'}</button>
    </form>
  )
}
