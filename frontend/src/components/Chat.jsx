import { useEffect, useRef, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import { v4 as uuidv4 } from 'uuid'
import {
  Send, Plus, Trash2, Heart, UserRound, BookOpen, AlertCircle,
  ShieldCheck, ArrowUpRight, MessageCircle, Wind, Moon, Brain, LoaderCircle, RefreshCw,
  Copy, Check, Square, ClipboardCheck, ArrowRight, Compass, Footprints,
} from 'lucide-react'
import { useApp } from '../context/AppContext.jsx'
import { useAuth } from '../context/AuthContext.jsx'
import { sendChatStream, clearSession, getChatHistory } from '../api/client.js'
import {
  canDeleteConversation,
  deleteConversationAndStartFresh,
  startNewConversation,
} from '../chat/conversationLifecycle.js'
import { messageCitations } from '../chat/citations.js'
import SaveNote from './SaveNote'
import './ChatPhase3.css'

const QUICK_STARTS = [
  { icon: Wind, title: 'I feel anxious', text: 'I feel anxious. Can we try a grounding exercise?', tint: 'sage' },
  { icon: Moon, title: 'Sleep has been hard', text: "I've been having trouble sleeping", tint: 'blue' },
  { icon: Brain, title: 'Help me focus', text: 'Can you suggest a way to handle exam stress and show me the source?', tint: 'plum' },
]

const CONVERSATION_MODES = [
  { id: 'listen', label: 'Just listen', Icon: Heart },
  { id: 'explore', label: 'Explore', Icon: Compass },
  { id: 'next_step', label: 'Next step', Icon: Footprints },
  { id: 'reflect', label: 'Reflect', Icon: BookOpen },
]

function formatTime(value, timeZone) {
  const date = value ? new Date(value) : new Date()
  if (Number.isNaN(date.getTime())) return ''
  try {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', ...(timeZone ? { timeZone } : {}) })
  } catch {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  }
}

function Message({ msg, timeZone, onCopy, copied }) {
  const isUser = msg.role === 'user'
  const citations = messageCitations(msg)
  return (
    <article className={`chat-message ${isUser ? 'from-user' : 'from-assistant'}`}>
      {!isUser && <div className="chat-avatar assistant-avatar"><Heart size={15} fill="currentColor" /></div>}
      <div className="chat-message-stack">
        <div className="chat-message-meta">
          <span>{isUser ? 'You' : 'MindCare'}</span>
          <time>{formatTime(msg.timestamp || msg.created_at, timeZone)}</time>
        </div>
        <div className="chat-bubble">
          {isUser ? <p>{msg.content}</p> : (
            <ReactMarkdown components={{
              p: ({ children }) => <p>{children}</p>,
              strong: ({ children }) => <strong>{children}</strong>,
              ul: ({ children }) => <ul>{children}</ul>,
              ol: ({ children }) => <ol>{children}</ol>,
              li: ({ children }) => <li>{children}</li>,
              a: ({ children, href }) => <a href={href} target="_blank" rel="noreferrer">{children}</a>,
              blockquote: ({ children }) => <blockquote>{children}</blockquote>,
            }}>{msg.content}</ReactMarkdown>
          )}
        </div>
        {isUser && <SaveNote text={msg.content} />}
        {citations.length > 0 && (
          <details className="chat-sources">
            <summary><BookOpen size={15} aria-hidden="true" /> {citations.length === 1 ? 'View source' : 'View sources (' + citations.length + ')'}</summary>
            {citations.map(source => (
              <div key={source.label} className="chat-source-entry">
                <strong>[{source.label}] {source.topic}</strong>
                <p>{source.summary}</p>
                <a href={source.url} target="_blank" rel="noopener noreferrer">
                  {source.title} · PDF p. {source.page} <ArrowUpRight size={13} aria-hidden="true" />
                </a>
              </div>
            ))}
          </details>
        )}
        {!isUser && (msg.safety_follow_up_required || msg.metadata?.safety_follow_up_required || msg.crisis_detected || msg.metadata?.crisis_detected) && (
          <div className="chat-message-badges">
            {(msg.safety_follow_up_required || msg.metadata?.safety_follow_up_required || msg.crisis_detected || msg.metadata?.crisis_detected) && <span className="safety-badge"><AlertCircle size={12} /> Safety check-in included</span>}
          </div>
        )}
        {!isUser && (
          <div className="chat-message-actions">
            <button
              type="button"
              className="chat-message-action"
              onClick={() => onCopy?.(msg)}
              aria-label={copied ? 'Response copied' : 'Copy MindCare response'}
              title={copied ? 'Copied to clipboard' : 'Copy response'}
            >
              {copied ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
              <span>{copied ? 'Copied' : 'Copy response'}</span>
            </button>
          </div>
        )}
      </div>
      {isUser && <div className="chat-avatar user-avatar"><UserRound size={15} /></div>}
    </article>
  )
}

function TypingIndicator({ status }) {
  return (
    <div className="chat-message from-assistant" role="status" aria-label="MindCare is responding">
      <div className="chat-avatar assistant-avatar"><Heart size={15} fill="currentColor" /></div>
      <div className="chat-message-stack">
        <div className="chat-message-meta"><span>MindCare</span><span>{status || 'Reading your message'}</span></div>
        <div className="chat-typing"><i /><i /><i /></div>
      </div>
    </div>
  )
}

function StreamingMessage({ content, status }) {
  return (
    <article className="chat-message from-assistant" aria-label="MindCare response in progress">
      <div className="chat-avatar assistant-avatar"><Heart size={15} fill="currentColor" /></div>
      <div className="chat-message-stack">
        <div className="chat-message-meta"><span>MindCare</span><span role="status">{['Checking your original wording', 'Checking the wellness library', 'Finding a grounding exercise'].includes(status) ? status : 'Writing a response'}</span></div>
        <div className="chat-bubble chat-streaming-bubble" aria-live="polite" aria-atomic="false">
          <ReactMarkdown>{content}</ReactMarkdown>
          <span className="chat-stream-cursor" aria-hidden="true" />
        </div>
      </div>
    </article>
  )
}

export default function Chat() {
  const { user } = useAuth()
  const {
    sessionId, setSessionId, createNewSession,
    currentEmotion, setRiskData, setRecommendations, setTrajectory,
    messages, addMessage, replaceMessages, pendingChatPrompt, setPendingChatPrompt,
    pendingAssessmentFollowUpId, setPendingAssessmentFollowUpId, setActivePage,
    conversationMode, setConversationMode,
  } = useApp()
  const [input, setInput] = useState('')
  const [agentStatus, setAgentStatus] = useState('')
  const [loading, setLoading] = useState(false)
  const [historyLoading, setHistoryLoading] = useState(false)
  const [notice, setNotice] = useState('')
  const [failedTurn, setFailedTurn] = useState(null)
  const [copiedMessageId, setCopiedMessageId] = useState(null)
  const [streamedResponse, setStreamedResponse] = useState('')
  const scrollAreaRef = useRef(null)
  const streamControllerRef = useRef(null)
  const shouldAutoScrollRef = useRef(true)
  const inputRef = useRef(null)
  const interacted = useRef(false)
  const isNewChat = messages.length <= 1 && (messages.length === 0 || messages[0]?.role === 'assistant') && !failedTurn
  const canDeleteActiveConversation = canDeleteConversation(messages, failedTurn)

  useEffect(() => {
    let alive = true
    interacted.current = false
    setNotice('')
    setCopiedMessageId(null)
    shouldAutoScrollRef.current = true
    replaceMessages([])
    setHistoryLoading(true)
    getChatHistory(sessionId)
      .then(({ data }) => {
        if (!alive || interacted.current || !Array.isArray(data.history) || data.history.length === 0) return
        const restored = data.history.map((row, index) => ({
          id: row.id || `${sessionId}-${index}`,
          role: row.role,
          content: row.content,
          timestamp: row.created_at || new Date().toISOString(),
          emotion: row.emotion,
          risk_score: row.risk_score,
          metadata: row.metadata || {},
        }))
        replaceMessages(restored)
      })
      .catch((error) => {
        // A 404 means this is a new session or its prior session was removed.
        if (alive && error.status !== 404) setNotice('Could not restore the previous conversation. You can still start a new message.')
      })
      .finally(() => { if (alive) setHistoryLoading(false) })
    return () => { alive = false }
  }, [sessionId, replaceMessages])

  useEffect(() => {
    if (!pendingChatPrompt) return
    setInput(pendingChatPrompt)
    setPendingChatPrompt('')
    window.setTimeout(() => inputRef.current?.focus(), 80)
  }, [pendingChatPrompt, setPendingChatPrompt])

  useEffect(() => {
    const area = scrollAreaRef.current
    if (isNewChat || !area || !shouldAutoScrollRef.current) return
    // Keep scrolling scoped to the chat viewport and only follow new messages when
    // the reader was already near the bottom. Older messages remain readable.
    area.scrollTo({ top: area.scrollHeight, behavior: 'smooth' })
  }, [messages, loading, streamedResponse, isNewChat])

  useEffect(() => {
    const textarea = inputRef.current
    if (!textarea) return
    textarea.style.height = 'auto'
    textarea.style.height = `${Math.min(textarea.scrollHeight, 140)}px`
  }, [input])

  const handleSend = async (providedText, retryTurn = null) => {
    const text = (providedText ?? input).trim()
    if (!text || loading || historyLoading) return
    const clientTurnId = retryTurn?.clientTurnId || uuidv4()
    const assessmentFollowUpId = retryTurn?.assessmentFollowUpId || pendingAssessmentFollowUpId || null
    const selectedConversationMode = retryTurn?.conversationMode || conversationMode || 'listen'
    if (!retryTurn && pendingAssessmentFollowUpId) setPendingAssessmentFollowUpId(null)
    interacted.current = true
    shouldAutoScrollRef.current = true
    setNotice('')
    setFailedTurn(null)
    if (!retryTurn) {
      setInput('')
      addMessage({ role: 'user', content: text })
    }
    setAgentStatus('')
    setLoading(true)
    setStreamedResponse('')
    const controller = new AbortController()
    streamControllerRef.current = controller
    try {
      const { data } = await sendChatStream({
        session_id: sessionId,
        client_turn_id: clientTurnId,
        message: text,
        conversation_mode: selectedConversationMode,
        ...(assessmentFollowUpId ? { assessment_follow_up_id: assessmentFollowUpId } : {}),
        // The backend reads canonical saved assessment data for pending safety follow-up.
        // Avoid sending questionnaire scores again from client-side state.
        emotion: currentEmotion?.confidence > 0 && currentEmotion?.emotion !== 'unavailable' ? currentEmotion.emotion : null,
      }, {
        signal: controller.signal,
        onStatus: setAgentStatus,
        onDelta: (delta) => setStreamedResponse(previous => previous + delta),
      })
      setStreamedResponse('')
      if (data.session_id && data.session_id !== sessionId) setSessionId(data.session_id)
      addMessage({
        role: 'assistant', content: data.response, citations: data.citations,
        safety_follow_up_required: data.safety_follow_up_required,
      })
      if (data.risk) setRiskData(data.risk)
      if (data.recommendations) setRecommendations(data.recommendations)
      if (data.trajectory) setTrajectory(data.trajectory)
      const feedback = [
        ...(Array.isArray(data.context_warnings) ? data.context_warnings : []),
        data.persistence_warning,
      ].filter(Boolean)
      setNotice(feedback.join(' '))
    } catch (error) {
      // Partial streamed text is never treated as a completed/saved assistant message.
      // A retry keeps the same turn ID, so a reply saved before a disconnect can be replayed.
      setStreamedResponse('')
      setFailedTurn({ clientTurnId, text, assessmentFollowUpId, conversationMode: selectedConversationMode })
      setNotice(controller.signal.aborted
        ? 'Response stopped before MindCare confirmed it was saved. Retry the same message to check or continue the turn.'
        : `MindCare couldn't confirm a response. ${error.message || 'Check your connection, then retry the same message.'}`)
    } finally {
      if (streamControllerRef.current === controller) streamControllerRef.current = null
      setLoading(false)
      setTimeout(() => inputRef.current?.focus(), 50)
    }
  }

  const resetTransientConversationState = () => {
    interacted.current = false
    setInput('')
    setFailedTurn(null)
    setCopiedMessageId(null)
    setStreamedResponse('')
    streamControllerRef.current?.abort()
    setNotice('')
  }

  const handleNewConversation = () => {
    // A new session is a local lifecycle change, not a request to delete saved history.
    // Keep retryable failed turns on screen until the user retries or resolves them.
    if (loading || historyLoading || failedTurn) return
    startNewConversation({
      createNewSession,
      resetTransientState: resetTransientConversationState,
    })
  }

  const handleDeleteConversation = async () => {
    if (loading || historyLoading || !canDeleteActiveConversation) return
    const confirmed = window.confirm('Delete this conversation and all its saved messages? This cannot be undone.')
    if (!confirmed) return

    try {
      await deleteConversationAndStartFresh({
        sessionId,
        deleteSession: clearSession,
        createNewSession,
        resetTransientState: resetTransientConversationState,
      })
    } catch (error) {
      setNotice(error?.status === 404
        ? 'This conversation was not found in saved history. Nothing was deleted, and your current view has been kept.'
        : `MindCare couldn't delete this conversation. ${error?.message || 'Please try again.'}`)
    }
  }

  const handleCopyMessage = async (message) => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard access is unavailable')
      await navigator.clipboard.writeText(message.content)
      setCopiedMessageId(message.id)
      setNotice('')
    } catch {
      setNotice('Your browser could not copy this response. You can still select the text and copy it manually.')
    }
  }

  return (
    <section className="chat-workspace" aria-label="Chat with MindCare">
      <header className="chat-panel-header">
        <div className="chat-title-lockup">
          <div className="chat-title-mark"><Heart size={18} fill="currentColor" /></div>
          <div>
            <h1>Talk to MindCare</h1>
            <p>A little space to think out loud</p>
          </div>
        </div>
        <div className="chat-header-actions">
          <div className="chat-secure-label"><ShieldCheck size={14} /><span>Account-protected</span></div>
          <button type="button" className="chat-icon-button chat-new-button" onClick={handleNewConversation} disabled={loading || historyLoading || Boolean(failedTurn)} aria-label="Start a new conversation" title="New conversation"><Plus size={17} /></button>
          <button type="button" className="chat-icon-button chat-delete-button" onClick={handleDeleteConversation} disabled={loading || historyLoading || !canDeleteActiveConversation} aria-label="Delete current conversation" title="Delete current conversation"><Trash2 size={17} /></button>
        </div>
      </header>

      <div className="chat-mode-bar">
        <span className="chat-mode-label">How would you like me to respond?</span>
        <div className="chat-mode-options" role="group" aria-label="Choose a conversation approach">
          {CONVERSATION_MODES.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              className={`chat-mode-option${conversationMode === id ? ' is-selected' : ''}`}
              onClick={() => setConversationMode(id)}
              aria-pressed={conversationMode === id}
              disabled={loading || historyLoading || Boolean(failedTurn)}
            >
              <Icon size={14} strokeWidth={1.8} aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      <div
        ref={scrollAreaRef}
        className={`chat-scroll-area${isNewChat ? ' is-new-chat' : ''}`}
        onScroll={(event) => {
          const { scrollTop, scrollHeight, clientHeight } = event.currentTarget
          shouldAutoScrollRef.current = scrollHeight - scrollTop - clientHeight < 120
        }}
      >
        <div className="chat-content-column">
          {isNewChat ? (
            <div className="chat-welcome">
              <img className="chat-landscape" src="/landscapes/hills.webp" width="1250" height="745" alt="" />
              <h2>{String(user?.display_name || '').trim() ? <>Hi, {String(user.display_name).trim().split(/\s+/)[0]}. </> : null}What’s on your <em>mind?</em></h2>
              <p className="chat-welcome-copy">Write a few words below, or pick a starting point to edit.</p>
              <div className="chat-prompt-grid">
                {QUICK_STARTS.map(({ icon: Icon, title, text, tint }) => (
                  <button key={title} type="button" className={`chat-prompt-card tint-${tint}`} onClick={() => { setInput(text); inputRef.current?.focus() }} disabled={loading || historyLoading || Boolean(failedTurn)}>
                    <span className="chat-prompt-icon"><Icon size={17} /></span>
                    <span className="chat-prompt-title">{title}</span>
                    <ArrowUpRight size={15} className="chat-prompt-arrow" />
                  </button>
                ))}
              </div>
              <section className="chat-checkin-invite" aria-label="Optional guided check-in">
                <span className="chat-checkin-invite-icon"><ClipboardCheck size={18} /></span>
                <div className="chat-checkin-invite-copy"><strong>Would a little structure help?</strong><p>Try an optional guided check-in, then come back here to reflect on the result.</p></div>
                <button type="button" onClick={() => setActivePage('assessment')} disabled={loading || historyLoading || Boolean(failedTurn)}>Explore check-ins <ArrowRight size={14} /></button>
              </section>
              <div className="chat-welcome-note"><ShieldCheck size={15} /><span>Your chat is associated with your account. Avoid sharing passwords or information you don't need to share.</span></div>
            </div>
          ) : (
            <div className="chat-message-list">
              {messages.map(msg => (
                <Message
                  key={msg.id}
                  msg={msg}
                  timeZone={user?.timezone}
                  onCopy={handleCopyMessage}
                  copied={copiedMessageId === msg.id}
                />
              ))}
              {loading && (streamedResponse ? <StreamingMessage content={streamedResponse} status={agentStatus} /> : <TypingIndicator status={agentStatus} />)}
            </div>
          )}
        </div>
      </div>

      {notice && (
        <div className={`chat-notice${failedTurn ? " is-retryable" : ""}`} role={failedTurn ? "alert" : "status"}>
          <span>{notice}</span>
          {failedTurn && <button type="button" className="chat-retry-button" onClick={() => handleSend(failedTurn.text, failedTurn)} disabled={loading}><RefreshCw size={14} /> Retry same message</button>}
        </div>
      )}

      <footer className="chat-composer-shell">
        <form className="chat-composer" onSubmit={(event) => { event.preventDefault(); handleSend() }}>
          <label className="sr-only" htmlFor="mindcare-chat-input">Your message</label>
          <textarea
            id="mindcare-chat-input"
            ref={inputRef}
            value={input}
            rows={1}
            maxLength={2000}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); handleSend() }
            }}
            placeholder="Write what’s on your mind…"
            disabled={loading || historyLoading || Boolean(failedTurn)}
          />
          {loading ? (
            <button
              type="button"
              className="chat-stop-button"
              onClick={() => streamControllerRef.current?.abort()}
              aria-label="Stop response"
              title="Stop response"
            >
              <Square size={14} fill="currentColor" />
            </button>
          ) : (
            <button type="submit" disabled={!input.trim() || historyLoading || Boolean(failedTurn)} aria-label="Send message" className="chat-send-button">
              <Send size={17} />
            </button>
          )}
        </form>
        <div className="chat-composer-meta">
          <span><kbd>Enter</kbd> to send <span className="meta-separator">·</span> <kbd>Shift + Enter</kbd> for a new line</span>
          <span className="chat-care-note">Not a substitute for professional care</span>
        </div>
      </footer>
    </section>
  )
}
