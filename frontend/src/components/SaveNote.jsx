import { useState } from 'react'
import { Bookmark } from 'lucide-react'
import { createChatMemory } from '../api/client.js'

export default function SaveNote({ text }) {
  const [draft, setDraft] = useState(null)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const busy = status === 'saving'

  async function approve() {
    if (busy || !draft || draft.trim().length < 2) return
    setStatus('saving')
    setError('')
    try {
      await createChatMemory(draft.trim())
      setDraft(null)
      setStatus('saved')
    } catch (err) {
      setStatus('')
      setError(err.message || 'Could not save the note. Please try again.')
    }
  }

  if (status === 'saved') return <small role="status">Note saved. Manage it in Profile.</small>
  if (draft === null) return (
    <button type="button" className="chat-message-action" onClick={() => setDraft(text.length <= 240 ? text : '')}>
      <Bookmark size={13} aria-hidden="true" /> Save note
    </button>
  )
  return (
    <div className="chat-note-review" onKeyDown={e => {
      if (e.key === 'Escape' && !busy) { setDraft(null); setError('') }
    }}>
      <label>Review your note
        <textarea autoFocus maxLength={240} rows={3} value={draft} disabled={busy}
          placeholder="Summarise the part you want to keep" onChange={e => setDraft(e.target.value)} />
      </label>
      <p>{draft.length}/240 · This note stays in Profile even if you delete this chat. Future replies can use it only when memory is on.</p>
      {error && <p role="alert">{error}</p>}
      <button type="button" disabled={busy || draft.trim().length < 2} onClick={approve}>
        {busy ? 'Saving…' : 'Confirm and save'}
      </button>
      <button type="button" disabled={busy} onClick={() => { setDraft(null); setError('') }}>Cancel</button>
    </div>
  )
}
