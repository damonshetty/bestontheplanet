'use client'

import { useActionState, useState } from 'react'

import { sendProposal, type ProposeState } from './actions'

const initial: ProposeState = { ok: false, errors: {}, values: {} }

export function ProposalForm({ stamp, template }: { stamp: string; template: string }) {
  const [state, action, pending] = useActionState(sendProposal, initial)
  const v = state.values
  // Extra empty rows belong to one render of the result; a new send starts from the sent rows.
  const [added, setAdded] = useState({ after: state, n: 0 })
  const extra = added.after === state ? added.n : 0
  // React resets the form after each send, so the rows come from the last sent values.
  const sent = Array.isArray(v.officialSource) && v.officialSource.length ? v.officialSource : ['']
  const sources = [...sent, ...Array<string>(extra).fill('')]
  const e = state.errors
  if (state.ok)
    return (
      <div className="flag" role="status">
        <p><strong>Thanks, your proposal is in the queue.</strong> A person reads every one. If it goes ahead it starts as a draft category with its own method review.</p>
      </div>
    )
  const err = (k: keyof typeof e) => (e[k] ? <span className="field-error">{e[k]}</span> : null)
  return (
    <form action={action} className="intake-form" noValidate>
      {e.form ? <p className="flag" role="alert">{e.form}</p> : null}
      <input type="hidden" name="stamp" value={stamp} />
      <div className="hp" aria-hidden="true"><label>Website<input type="text" name="website" tabIndex={-1} autoComplete="off" /></label></div>
      <label>Category name<input name="name" defaultValue={String(v.name ?? '')} maxLength={80} required placeholder="e.g. Squash (PSA World Tour)" /></label>
      {err('name')}
      <label>Where it fits (optional)<input name="parentHint" defaultValue={String(v.parentHint ?? '')} maxLength={80} placeholder="e.g. Racket sports" /></label>
      <label>How are results decided and published?<textarea name="whyRankable" defaultValue={String(v.whyRankable ?? '')} maxLength={1000} rows={4} required /></label>
      {err('whyRankable')}
      <fieldset>
        <legend>Official sources (at least one, required)</legend>
        <p className="meta">Pages from the governing body, federation, tour, league or record keeper that publish results or rankings, or the subjectThe governing body, tour or league pages that publish results or rankings. Wikis and social media do not count.apos;s own site. Wikis, social media, score aggregators and The governing body, tour or league pages that publish results or rankings. Wikis and social media do not count.quot;top 10The governing body, tour or league pages that publish results or rankings. Wikis and social media do not count.quot; list sites do not count.</p>
        {sources.map((s, i) => <input key={i} type="url" name="officialSource" defaultValue={s} aria-label={`Official source ${i + 1}`} placeholder="https://…" />)}
        {sources.length < 5 ? <button type="button" className="link-button" onClick={() => setAdded({ after: state, n: extra + 1 })}>Add another source</button> : null}
      </fieldset>
      {err('officialSources')}
      <label>Example config (JSON, required)
        <textarea name="exampleConfig" defaultValue={String(v.exampleConfig ?? template)} rows={14} spellCheck={false} className="mono" required />
      </label>
      <p className="meta">Start from the template. It is checked by the same parser the rankings use, and is always saved as a draft.</p>
      {err('exampleConfig')}
      <label>Your name, for credit<input name="contributorName" defaultValue={String(v.contributorName ?? '')} maxLength={40} required /></label>
      {err('contributorName')}
      <label>Your email (never shown)<input type="email" name="contributorEmail" defaultValue={String(v.contributorEmail ?? '')} maxLength={120} required /></label>
      {err('contributorEmail')}
      <label className="check"><input type="checkbox" name="adultConfirmed" value="yes" defaultChecked={v.adultConfirmed === 'yes'} required /> I am 18 or over</label>
      {err('adultConfirmed')}
      <button type="submit" className="button" disabled={pending}>{pending ? 'Sending…' : 'Send proposal'}</button>
    </form>
  )
}
