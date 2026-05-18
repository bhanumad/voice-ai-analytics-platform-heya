import { useState, useRef, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { useAuth } from '../../context/AuthContext'
import api from '../../api/apiClient'
import '../../App.css'

const pillItem = {
  hidden: { opacity: 0, scale: 0.85, y: 6 },
  show:   { opacity: 1, scale: 1,    y: 0, transition: { type: 'spring', stiffness: 340, damping: 22 } },
}
const msgVariant = {
  hidden: { opacity: 0, y: 14 },
  show:   { opacity: 1, y: 0, transition: { duration: 0.25, ease: 'easeOut' } },
}

const PILLS = [
  'How many calls do I have?',
  'What is our call success rate?',
  'What are callers mostly calling about?',
  'What is the average engagement score?',
  'Which calls went poorly and why?',
  'What time of day are we busiest?',
  'How are customers feeling?',
  'How many calls are improving vs deteriorating?',
  'Tell me about the worst performing calls',
  'What is the average silence ratio?',
]

const CONFIDENCE_META = {
  VERIFIED: { label: 'Verified from database',  color: '#22c55e', bg: '#22c55e15' },
  HIGH:     { label: 'Grounded in statistics',  color: '#6ee7b7', bg: '#6ee7b715' },
  MEDIUM:   { label: 'AI + call records',        color: '#fbbf24', bg: '#fbbf2415' },
  LOW:      { label: 'Limited data',             color: '#fb923c', bg: '#fb923c15' },
}

function ConfidenceBadge({ confidence }) {
  const meta = CONFIDENCE_META[confidence] || CONFIDENCE_META.HIGH
  return (
    <span style={{
      fontFamily: "'DM Mono'", fontSize: 10, letterSpacing: '0.04em',
      color: meta.color, background: meta.bg,
      border: `1px solid ${meta.color}40`,
      borderRadius: 5, padding: '2px 8px',
    }}>
      {meta.label}
    </span>
  )
}

export default function AskYourData() {
  const { user }   = useAuth()
  const clientId   = user?.client_id
  const bottomRef  = useRef(null)

  const [messages, setMessages] = useState([
    {
      role: 'system',
      text: 'Ask me anything about your calls — volumes, topics, engagement, sentiment, peak hours, worst calls, and more. Every answer is grounded in your actual call data.',
    }
  ])
  const [input,   setInput]   = useState('')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  async function send(q) {
    const question = (q || input).trim()
    if (!question || loading) return
    setInput('')

    const userMsg = { role: 'user', text: question }
    setMessages(prev => [...prev, userMsg])
    setLoading(true)

    // Send last 12 messages (6 full Q&A turns) as conversation memory
    const history = messages
      .filter(m => m.role === 'user' || m.role === 'assistant')
      .slice(-12)
      .map(m => ({ role: m.role, content: m.text }))

    try {
      const res = await api.post('/query', {
        question,
        client_id: clientId,
        history,
      })
      setMessages(prev => [...prev, {
        role:       'assistant',
        text:       res.data.answer,
        route:      res.data.route,
        confidence: res.data.confidence,
        sources:    res.data.sources || [],
      }])
    } catch (e) {
      const detail = e.response?.data?.detail
      const errText = detail
        ? `Error: ${detail}`
        : 'Could not reach the server. Make sure the backend is running on port 8000.'
      setMessages(prev => [...prev, {
        role:       'assistant',
        text:       errText,
        route:      'error',
        confidence: null,
        sources:    [],
      }])
    } finally {
      setLoading(false)
    }
  }

  function clearConversation() {
    setMessages([{
      role: 'system',
      text: 'Ask me anything about your calls — volumes, topics, engagement, sentiment, peak hours, worst calls, and more. Every answer is grounded in your actual call data.',
    }])
  }

  return (
    <div className="chat-shell">
      <div className="page-header">
        <div>
          <h2 className="page-title">Ask Your Data</h2>
          <div className="page-sub">Every answer comes from your call records — zero hallucination</div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {/* Session memory indicator */}
          {messages.filter(m => m.role === 'user' || m.role === 'assistant').length > 0 && (
            <span style={{
              fontFamily: "'DM Mono'", fontSize: 10, letterSpacing: '0.04em',
              color: 'var(--accent2)', background: '#818cf812',
              border: '1px solid #818cf830', borderRadius: 5, padding: '3px 9px',
            }}>
              ↺ {Math.min(messages.filter(m => m.role === 'user' || m.role === 'assistant').length, 12)} msgs in memory
            </span>
          )}
          <motion.button
            className="export-btn"
            style={{ fontSize: 11, padding: '5px 12px' }}
            onClick={clearConversation}
            whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.95 }}
            transition={{ type: 'spring', stiffness: 400, damping: 20 }}
          >
            Clear
          </motion.button>
          <span className="tag tag-purple">RAG</span>
        </div>
      </div>

      {/* Suggestion pills — staggered */}
      <motion.div
        className="query-pills"
        style={{ marginBottom: 20 }}
        initial="hidden"
        animate="show"
        variants={{ hidden:{}, show:{ transition:{ staggerChildren:0.05 } } }}
      >
        {PILLS.map(p => (
          <motion.span key={p} className="pill" variants={pillItem}
            whileHover={{ scale: 1.06, y: -2 }} whileTap={{ scale: 0.93 }}
            onClick={() => send(p)}>{p}</motion.span>
        ))}
      </motion.div>

      {/* Chat messages */}
      <div className="chat-messages">
        <AnimatePresence initial={false}>
        {messages.map((m, i) => (
          <motion.div key={i} className={`chat-msg chat-msg-${m.role}`}
            variants={msgVariant}
            initial="hidden"
            animate="show"
          >
            {m.role === 'user'      && <div className="chat-avatar user-avatar">You</div>}
            {m.role === 'assistant' && <div className="chat-avatar ai-avatar">AI</div>}
            {m.role === 'system'    && <div className="chat-avatar sys-avatar">H</div>}
            <div className="chat-bubble">
              <div className="chat-text" style={{ whiteSpace: 'pre-wrap' }}>{m.text}</div>

              {/* Confidence + route badges */}
              {m.role === 'assistant' && m.confidence && (
                <div className="chat-meta" style={{ marginTop: 8, display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  <ConfidenceBadge confidence={m.confidence} />
                  {m.route && m.route !== 'error' && (
                    <span className={`answer-route ${m.route?.includes('sql') ? 'route-sql' : 'route-semantic'}`}>
                      {m.route}
                    </span>
                  )}
                </div>
              )}

              {/* Source call IDs */}
              {m.sources?.length > 0 && (
                <details style={{ marginTop: 8 }}>
                  <summary style={{ fontFamily: "'DM Mono'", fontSize: 10, color: 'var(--muted)', cursor: 'pointer', letterSpacing: '0.04em' }}>
                    {m.sources.length} source call{m.sources.length !== 1 ? 's' : ''}
                  </summary>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                    {m.sources.map(id => (
                      <span key={id} style={{
                        fontFamily: "'DM Mono'", fontSize: 10,
                        color: 'var(--muted2)', background: 'var(--surface2)',
                        border: '1px solid var(--border2)', borderRadius: 4, padding: '2px 7px',
                      }}>
                        {id}
                      </span>
                    ))}
                  </div>
                </details>
              )}
            </div>
          </motion.div>
        ))}
        </AnimatePresence>

        <AnimatePresence>
          {loading && (
            <motion.div
              className="chat-msg chat-msg-assistant"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
            >
              <div className="chat-avatar ai-avatar">AI</div>
              <div className="chat-bubble">
                <div className="chat-typing"><span/><span/><span/></div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <div className="chat-input-row">
        <input
          className="query-input"
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && send()}
          placeholder="Ask anything about your calls..."
          disabled={loading}
        />
        <motion.button className="query-btn" onClick={() => send()} disabled={loading || !input.trim()}
          whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.95 }}
          transition={{ type: 'spring', stiffness: 400, damping: 20 }}>
          {loading ? '...' : 'Send →'}
        </motion.button>
      </div>
    </div>
  )
}
