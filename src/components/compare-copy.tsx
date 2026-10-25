'use client'

import { useState } from 'react'

export function CompareCopy({ path }: { path: string }) {
  const [note, setNote] = useState('')
  return (
    <span className="share-actions">
      <button
        type="button"
        onClick={() => {
          const url = new URL(path, window.location.origin).toString()
          navigator.clipboard.writeText(url).then(
            () => setNote('Copied'),
            () => setNote('Select the address in the bar'),
          )
        }}
      >
        Copy link
      </button>
      {note ? <span>{note}</span> : null}
    </span>
  )
}
