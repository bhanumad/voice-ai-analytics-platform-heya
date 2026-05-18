import { useState, useEffect, useRef, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { useAuth } from '../context/AuthContext'
import api from '../api/apiClient'
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer, Cell, Legend,
} from 'recharts'
import AudioPlayer from '../components/AudioPlayer'
import '../App.css'
import './AdminApp.css'

// ── Motion presets ────────────────────────────────────────────────────────────
const E = [0.22, 1, 0.36, 1]
const fadeUp    = { hidden: { opacity: 0, y: 20 }, show: { opacity: 1, y: 0, transition: { duration: 0.45, ease: E } } }
const fadeIn    = { hidden: { opacity: 0 },         show: { opacity: 1, transition: { duration: 0.3 } } }
const kpiStagger = { hidden: {}, show: { transition: { staggerChildren: 0.07 } } }
const rowStagger = { hidden: {}, show: { transition: { staggerChildren: 0.04 } } }

const TT = {
  contentStyle: { background: '#0d0d14', border: '1px solid #818cf830', borderRadius: 6, fontFamily: "'DM Mono'" },
  labelStyle:   { color: '#f1f5f9', fontSize: 11 },
  itemStyle:    { color: '#94a3b8', fontSize: 11 },
}

const GRADE_COLORS  = { A: '#22c55e', B: '#6ee7b7', C: '#fbbf24', D: '#fb923c', F: '#ef4444' }
const EMOTION_COLORS = {
  happy: '#22c55e', sad: '#60a5fa', angry: '#ef4444',
  neutral: '#94a3b8', fearful: '#fb923c', disgusted: '#a3e635', surprised: '#c084fc',
}
const healthColor = { healthy: '#22c55e', warning: '#fbbf24', critical: '#ef4444', inactive: '#475569' }

function clientHealth(c) {
  if (!c.total_calls) return 'inactive'
  if (c.pending_queue > 10 || c.success_rate < 40) return 'critical'
  if (c.pending_queue > 3  || c.success_rate < 65) return 'warning'
  return 'healthy'
}

function IcoMic() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ width: '100%', height: '100%' }}>
      <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/>
      <path d="M19 10v2a7 7 0 0 1-14 0v-2"/>
      <line x1="12" x2="12" y1="19" y2="22"/>
    </svg>
  )
}

function QualityBadge({ score, grade }) {
  if (score == null) return <span style={{ color: 'var(--muted)' }}>—</span>
  const color = GRADE_COLORS[grade] || '#64748b'
  return <span style={{ color, fontWeight: 700, fontFamily: "'DM Mono'" }}>{grade}<span style={{ opacity: 0.6, fontWeight: 400, marginLeft: 3 }}>{score}</span></span>
}

function EmotionBadge({ emotion, score }) {
  const color = EMOTION_COLORS[emotion]
  if (!color) return null
  return (
    <span className="emotion-badge" style={{ borderColor: color + '40', color }}>
      {emotion}
      {score != null && <span style={{ opacity: 0.6, fontSize: 9, marginLeft: 3 }}>{Math.round(score * 100)}%</span>}
    </span>
  )
}

const REFRESH_SEC = 30

export default function AdminApp() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()

  const [tab,           setTab]           = useState('overview')
  const [feedCalls,     setFeedCalls]     = useState([])
  const [feedLoad,      setFeedLoad]      = useState(false)
  const [feedFetched,   setFeedFetched]   = useState(false)
  const [feedNewIds,    setFeedNewIds]    = useState(new Set())
  const [feedSync,      setFeedSync]      = useState(null)
  const [feedCountdown, setFeedCountdown] = useState(5)
  const feedSeenRef = useRef(new Set())
  const [overview,      setOverview]      = useState(null)
  const [loading,       setLoading]       = useState(true)
  const [countdown,     setCountdown]     = useState(REFRESH_SEC)
  const [lastSync,      setLastSync]      = useState(null)
  const [selected,      setSelected]      = useState(null)
  const [clientStats,   setClientStats]   = useState(null)
  const [clientInsights,setClientInsights]= useState([])
  const [drillLoad,     setDrillLoad]     = useState(false)
  const [callRow,       setCallRow]       = useState(null)
  const [callDetail,    setCallDetail]    = useState(null)
  const [callDetailLoad,setCallDetailLoad]= useState(false)
  const [users,         setUsers]         = useState([])
  const [usersLoad,     setUsersLoad]     = useState(false)
  const [usersFetched,  setUsersFetched]  = useState(false)
  const [createForm,    setCreateForm]    = useState({ email: '', password: '', role: 'client', client_id: '' })
  const [createMsg,     setCreateMsg]     = useState({ err: '', ok: '' })
  const [creating,      setCreating]      = useState(false)
  const [deleting,      setDeleting]      = useState(null)

  function fetchOverview(silent = false) {
    if (!silent) setLoading(true)
    api.get('/admin/clients/overview')
      .then(r => { setOverview(r.data); setLastSync(new Date()); setCountdown(REFRESH_SEC) })
      .catch(console.error)
      .finally(() => setLoading(false))
  }

  useEffect(() => { fetchOverview() }, [])
  useEffect(() => {
    const tick = setInterval(() => {
      setCountdown(c => { if (c <= 1) { fetchOverview(true); return REFRESH_SEC } return c - 1 })
    }, 1000)
    return () => clearInterval(tick)
  }, [])

  useEffect(() => {
    if (!callRow) { setCallDetail(null); return }
    setCallDetailLoad(true)
    api.get(`/call/${callRow.call_id}`)
      .then(r => setCallDetail(r.data))
      .catch(() => setCallDetail(null))
      .finally(() => setCallDetailLoad(false))
  }, [callRow])

  const fetchAdminFeed = useCallback((silent = false) => {
    if (!silent) setFeedLoad(true)
    api.get('/admin/feed')
      .then(r => {
        const fresh = r.data.calls || []
        const freshNew = new Set()
        fresh.forEach(c => {
          if (!feedSeenRef.current.has(c.call_id)) {
            freshNew.add(c.call_id)
            feedSeenRef.current.add(c.call_id)
          }
        })
        setFeedCalls(fresh)
        if (freshNew.size > 0) {
          setFeedNewIds(freshNew)
          setTimeout(() => setFeedNewIds(new Set()), 3500)
        }
        setFeedSync(new Date())
        setFeedCountdown(5)
        setFeedFetched(true)
      })
      .catch(console.error)
      .finally(() => setFeedLoad(false))
  }, [])

  useEffect(() => { if (tab === 'feed' && !feedFetched) fetchAdminFeed() }, [tab, feedFetched, fetchAdminFeed])
  useEffect(() => {
    if (tab !== 'feed') return
    const tick = setInterval(() => {
      setFeedCountdown(c => { if (c <= 1) { fetchAdminFeed(true); return 5 } return c - 1 })
    }, 1000)
    return () => clearInterval(tick)
  }, [tab, fetchAdminFeed])

  useEffect(() => {
    if (tab === 'users' && !usersFetched) {
      setUsersLoad(true)
      api.get('/admin/users')
        .then(r => { setUsers(r.data.users || []); setUsersFetched(true) })
        .catch(console.error)
        .finally(() => setUsersLoad(false))
    }
  }, [tab, usersFetched])

  async function drillInto(client) {
    setSelected(client); setDrillLoad(true)
    try {
      const [s, i] = await Promise.all([api.get(`/stats/${client.client_id}`), api.get(`/insights/${client.client_id}`)])
      setClientStats(s.data)
      setClientInsights(i.data.insights || [])
    } catch (e) { console.error(e) }
    finally { setDrillLoad(false) }
  }

  async function handleCreateUser(e) {
    e.preventDefault(); setCreateMsg({ err: '', ok: '' }); setCreating(true)
    try {
      await api.post('/admin/users', {
        email: createForm.email, password: createForm.password, role: createForm.role,
        client_id: createForm.role === 'client' ? createForm.client_id : null,
      })
      setCreateMsg({ err: '', ok: `User ${createForm.email} created.` })
      setCreateForm({ email: '', password: '', role: 'client', client_id: '' })
      const r = await api.get('/admin/users'); setUsers(r.data.users || [])
    } catch (err) {
      setCreateMsg({ ok: '', err: err.response?.data?.detail || 'Failed to create user' })
    } finally { setCreating(false) }
  }

  async function handleDeleteUser(uid, email) {
    if (!window.confirm(`Delete ${email}?`)) return
    setDeleting(uid)
    try {
      await api.delete(`/admin/users/${uid}`)
      setUsers(p => p.filter(u => u.user_id !== uid))
    } catch (err) { alert(err.response?.data?.detail || 'Delete failed') }
    finally { setDeleting(null) }
  }

  const clients      = overview?.clients || []
  const totalCalls   = clients.reduce((s, c) => s + c.total_calls,     0)
  const totalProc    = clients.reduce((s, c) => s + c.processed_calls, 0)
  const totalPending = overview?.total_pending ?? 0
  const procPct      = totalCalls ? ((totalProc / totalCalls) * 100).toFixed(1) : '0.0'
  const avgEng       = clients.length ? (clients.reduce((s, c) => s + (c.avg_engagement || 0), 0) / clients.length).toFixed(1) : '—'
  const queueStatus  = totalPending === 0 ? 'healthy' : totalPending < 10 ? 'warning' : 'critical'

  const comparisonData = clients.map(c => ({
    name:       c.name.length > 10 ? c.name.slice(0, 10) + '…' : c.name,
    success:    c.success_rate,
    engagement: c.avg_engagement || 0,
    efficiency: c.total_calls ? Math.round(c.processed_calls / c.total_calls * 100) : 0,
  }))

  const KPIS = [
    { label: 'TOTAL CLIENTS',   value: clients.length,             sub: 'tenants on platform',    color: 'var(--accent2)' },
    { label: 'TOTAL CALLS',     value: totalCalls,                 sub: `${totalProc} processed`, color: 'var(--accent)' },
    { label: 'PROCESSING RATE', value: procPct + '%',              sub: 'calls with insights',    color: '#6ee7b7' },
    { label: 'QUEUE DEPTH',     value: totalPending,               sub: 'pending pipeline',       color: totalPending > 0 ? '#fbbf24' : '#22c55e' },
    { label: 'PLATFORM USERS',  value: overview?.total_users ?? '—', sub: 'across all clients',  color: '#c084fc' },
    { label: 'AVG ENGAGEMENT',  value: avgEng,                     sub: 'platform-wide',         color: 'var(--accent3)' },
  ]

  return (
    <div className="shell">

      {/* ── Header ───────────────────────────────────────────────────────────── */}
      <motion.header
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: E }}
      >
        <div className="logo">
          <div className="logo-mark" style={{ color: '#fff' }}><IcoMic /></div>
          <div>
            <div className="logo-text">Heya AI</div>
            <div className="logo-sub">God View · Platform Operations</div>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div className="admin-tabs">
            {['overview', 'feed', 'users'].map(t => (
              <motion.button
                key={t}
                className={`admin-tab ${tab === t ? 'admin-tab-active' : ''}`}
                onClick={() => setTab(t)}
                whileHover={{ opacity: 0.85 }}
                whileTap={{ scale: 0.96 }}
              >
                {t.charAt(0).toUpperCase() + t.slice(1)}
              </motion.button>
            ))}
          </div>
          <span className="admin-badge">HEYA_ADMIN</span>
          <motion.button
            className="logout-btn"
            onClick={() => { logout(); navigate('/login') }}
            whileHover={{ borderColor: 'var(--warn)', color: 'var(--warn)' }}
            whileTap={{ scale: 0.96 }}
          >
            Sign out
          </motion.button>
        </div>
      </motion.header>

      {/* ── System status bar ────────────────────────────────────────────────── */}
      <motion.div
        className="sys-bar"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.2, duration: 0.4 }}
      >
        {[
          { label: 'API ONLINE',           status: 'online' },
          { label: 'DB CONNECTED',         status: 'online' },
          { label: `QUEUE: ${totalPending} PENDING`, status: queueStatus },
          { label: `${clients.length} CLIENTS ACTIVE`, status: 'online' },
        ].map(s => (
          <div key={s.label} className={`sys-indicator sys-${s.status}`}>
            <span className="sys-dot" />
            {s.label}
          </div>
        ))}
        <div style={{ flex: 1 }} />
        <div className="sys-meta">
          AUTO-REFRESH <span style={{ color: 'var(--accent2)', marginLeft: 4 }}>{countdown}s</span>
        </div>
        {lastSync && (
          <div className="sys-meta">
            LAST SYNC <span style={{ color: 'var(--muted2)', marginLeft: 4 }}>
              {lastSync.toLocaleTimeString('en-AU', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </span>
          </div>
        )}
      </motion.div>

      {loading && <div className="loading-bar" />}

      {/* ── Tab Content ──────────────────────────────────────────────────────── */}
      <AnimatePresence mode="wait">
        <motion.div
          key={tab}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.28, ease: E }}
        >

          {/* ════════════════════ OVERVIEW ════════════════════ */}
          {tab === 'overview' && (
            <>
              <div className="section-label">PLATFORM METRICS</div>

              {/* KPI Grid */}
              <motion.div
                className="god-kpi-grid"
                variants={kpiStagger}
                initial="hidden"
                animate="show"
              >
                {KPIS.map(k => (
                  <motion.div key={k.label} className="god-kpi" variants={fadeUp} whileHover={{ y: -2, transition: { duration: 0.15 } }}>
                    <div className="god-kpi-label">{k.label}</div>
                    <div className="god-kpi-value" style={{ color: k.color }}>{k.value}</div>
                    <div className="god-kpi-sub">{k.sub}</div>
                  </motion.div>
                ))}
              </motion.div>

              {/* Client Matrix */}
              <div className="section-label" style={{ marginTop: 8 }}>CLIENT MATRIX</div>
              <motion.div
                className="card"
                style={{ padding: 0, overflow: 'hidden', marginBottom: 24 }}
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.3, duration: 0.45, ease: E }}
              >
                <div className="table-wrap" style={{ margin: 0 }}>
                  <table className="god-table">
                    <thead>
                      <tr>
                        <th style={{ width: 28 }}></th>
                        <th>CLIENT</th>
                        <th>CALLS</th>
                        <th>PROCESSED</th>
                        <th>QUEUE</th>
                        <th>SUCCESS</th>
                        <th>AVG ENG</th>
                        <th>USERS</th>
                        <th>LAST ACTIVE</th>
                      </tr>
                    </thead>
                    <motion.tbody variants={rowStagger} initial="hidden" animate="show">
                      {clients.length === 0 ? (
                        <tr><td colSpan={9} style={{ textAlign: 'center', padding: 32, color: 'var(--muted)', fontFamily: "'DM Mono'", fontSize: 12 }}>
                          {loading ? 'Loading…' : 'No clients found'}
                        </td></tr>
                      ) : clients.map(c => {
                        const health = clientHealth(c)
                        const effPct = c.total_calls ? Math.round(c.processed_calls / c.total_calls * 100) : 0
                        return (
                          <motion.tr
                            key={c.client_id}
                            variants={fadeUp}
                            className={`god-row ${selected?.client_id === c.client_id ? 'god-row-active' : ''}`}
                            onClick={() => drillInto(c)}
                            whileHover={{ backgroundColor: 'rgba(255,255,255,0.04)' }}
                          >
                            <td><span className="health-dot" style={{ background: healthColor[health], boxShadow: `0 0 6px ${healthColor[health]}80` }} /></td>
                            <td>
                              <div style={{ fontWeight: 700, fontSize: 13, letterSpacing: '-0.01em' }}>{c.name}</div>
                              <div style={{ fontFamily: "'DM Mono'", fontSize: 10, color: 'var(--muted)', marginTop: 2 }}>{c.client_id}</div>
                            </td>
                            <td style={{ fontFamily: "'DM Mono'", fontSize: 14, fontWeight: 700 }}>{c.total_calls}</td>
                            <td>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                <div style={{ width: 52, height: 4, background: '#ffffff0f', borderRadius: 2, overflow: 'hidden' }}>
                                  <div style={{ width: `${effPct}%`, height: '100%', background: effPct === 100 ? '#22c55e' : '#818cf8', borderRadius: 2 }} />
                                </div>
                                <span style={{ fontFamily: "'DM Mono'", fontSize: 11, color: 'var(--muted2)' }}>{c.processed_calls}/{c.total_calls}</span>
                              </div>
                            </td>
                            <td>
                              <span style={{
                                fontFamily: "'DM Mono'", fontSize: 13, fontWeight: 700,
                                color: c.pending_queue > 5 ? '#ef4444' : c.pending_queue > 0 ? '#fbbf24' : '#22c55e',
                              }}>{c.pending_queue}</span>
                            </td>
                            <td>
                              <span style={{
                                fontFamily: "'DM Mono'", fontSize: 13, fontWeight: 700,
                                color: c.success_rate >= 70 ? '#22c55e' : c.success_rate >= 50 ? '#fbbf24' : '#ef4444',
                              }}>{c.success_rate}%</span>
                            </td>
                            <td style={{ fontFamily: "'DM Mono'", fontSize: 12, color: 'var(--muted2)' }}>{c.avg_engagement ?? '—'}</td>
                            <td style={{ fontFamily: "'DM Mono'", fontSize: 12, color: 'var(--muted2)' }}>{c.user_count}</td>
                            <td style={{ fontFamily: "'DM Mono'", fontSize: 11, color: 'var(--muted)' }}>
                              {c.last_call_at
                                ? new Date(c.last_call_at).toLocaleDateString('en-AU', { day: '2-digit', month: 'short', year: 'numeric' })
                                : 'No calls yet'}
                            </td>
                          </motion.tr>
                        )
                      })}
                    </motion.tbody>
                  </table>
                </div>
              </motion.div>

              {/* Comparison Charts */}
              {comparisonData.length > 0 && (
                <>
                  <div className="section-label">CROSS-CLIENT ANALYTICS</div>
                  <div className="chart-grid">
                    {[
                      {
                        title: 'Success Rate vs Engagement', desc: 'side-by-side per client', tag: 'COMPARISON', tagClass: 'tag-purple',
                        chart: (
                          <BarChart data={comparisonData} margin={{ top: 5, right: 16, left: -10, bottom: 5 }}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#ffffff08" />
                            <XAxis dataKey="name" tick={{ fill: '#64748b', fontSize: 11 }} />
                            <YAxis tick={{ fill: '#64748b', fontSize: 11 }} domain={[0, 100]} />
                            <Tooltip {...TT} formatter={(v, n) => [`${v.toFixed(1)}${n === 'success' ? '%' : '/100'}`, n === 'success' ? 'Success Rate' : 'Avg Engagement']} />
                            <Legend iconSize={8} formatter={v => <span style={{ color: '#94a3b8', fontSize: 10 }}>{v === 'success' ? 'SUCCESS %' : 'ENGAGEMENT'}</span>} />
                            <Bar dataKey="success"    fill="#6ee7b7" radius={[3,3,0,0]} maxBarSize={40} />
                            <Bar dataKey="engagement" fill="#818cf8" radius={[3,3,0,0]} maxBarSize={40} />
                          </BarChart>
                        ),
                      },
                      {
                        title: 'Processing Efficiency', desc: '% of calls with full audio insights processed', tag: 'PIPELINE', tagClass: 'tag-green',
                        chart: (
                          <BarChart data={comparisonData} margin={{ top: 5, right: 16, left: -10, bottom: 5 }}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#ffffff08" />
                            <XAxis dataKey="name" tick={{ fill: '#64748b', fontSize: 11 }} />
                            <YAxis tick={{ fill: '#64748b', fontSize: 11 }} domain={[0, 100]} unit="%" />
                            <Tooltip {...TT} formatter={v => [`${v}%`, 'Processed']} />
                            <Bar dataKey="efficiency" radius={[3,3,0,0]} maxBarSize={60}>
                              {comparisonData.map((d, i) => (
                                <Cell key={i} fill={d.efficiency === 100 ? '#22c55e' : d.efficiency >= 70 ? '#818cf8' : '#fbbf24'} />
                              ))}
                            </Bar>
                          </BarChart>
                        ),
                      },
                    ].map((c, i) => (
                      <motion.div
                        key={c.title}
                        className="card"
                        initial={{ opacity: 0, y: 16 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: 0.45 + i * 0.1, duration: 0.45, ease: E }}
                      >
                        <div className="card-header">
                          <div>
                            <div className="card-title">{c.title}</div>
                            <div className="card-desc">{c.desc}</div>
                          </div>
                          <span className={`tag ${c.tagClass}`}>{c.tag}</span>
                        </div>
                        <div className="chart-wrap">
                          <ResponsiveContainer width="100%" height={200}>{c.chart}</ResponsiveContainer>
                        </div>
                      </motion.div>
                    ))}
                  </div>
                </>
              )}

              {/* Drill-down Panel */}
              <AnimatePresence>
                {selected && (
                  <motion.div
                    className="god-drill"
                    initial={{ opacity: 0, y: 20, scaleY: 0.95 }}
                    animate={{ opacity: 1, y: 0, scaleY: 1 }}
                    exit={{ opacity: 0, y: -12, scaleY: 0.97 }}
                    transition={{ duration: 0.38, ease: E }}
                    style={{ transformOrigin: 'top' }}
                  >
                    <div className="section-label" style={{ marginBottom: 16 }}>
                      DRILL-DOWN: <span style={{ color: 'var(--accent2)' }}>{selected.name}</span>
                      <span style={{ fontFamily: "'DM Mono'", fontSize: 10, color: 'var(--muted)', marginLeft: 8 }}>{selected.client_id}</span>
                      <button className="clear-btn" onClick={() => { setSelected(null); setClientStats(null); setClientInsights([]) }}>✕ close</button>
                    </div>

                    {drillLoad && <div className="loading-bar" />}

                    {clientStats && (
                      <motion.div
                        className="god-kpi-grid"
                        style={{ gridTemplateColumns: 'repeat(4, 1fr)', marginBottom: 20 }}
                        variants={kpiStagger} initial="hidden" animate="show"
                      >
                        {[
                          { label: 'TOTAL CALLS',  value: clientStats.total_calls,          sub: `${clientStats.audio_processed} with insights`, color: 'var(--accent)' },
                          { label: 'SUCCESS RATE', value: clientStats.success_rate + '%',   sub: 'calls resolved', color: clientStats.success_rate >= 70 ? '#22c55e' : '#fbbf24' },
                          { label: 'AVG DURATION', value: clientStats.avg_duration_sec + 's', sub: 'per call',   color: 'var(--accent2)' },
                          { label: 'PENDING',      value: clientStats.pending_audio,        sub: 'awaiting pipeline', color: clientStats.pending_audio > 0 ? '#fbbf24' : '#22c55e' },
                        ].map(k => (
                          <motion.div key={k.label} className="god-kpi" variants={fadeUp}>
                            <div className="god-kpi-label">{k.label}</div>
                            <div className="god-kpi-value" style={{ color: k.color }}>{k.value}</div>
                            <div className="god-kpi-sub">{k.sub}</div>
                          </motion.div>
                        ))}
                      </motion.div>
                    )}

                    {clientInsights.length > 0 && (
                      <motion.div
                        className="card"
                        style={{ padding: 0, overflow: 'hidden' }}
                        initial={{ opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: 0.2, duration: 0.4, ease: E }}
                      >
                        <div className="table-wrap" style={{ margin: 0 }}>
                          <table className="god-table">
                            <thead>
                              <tr>
                                <th>CALL ID</th><th>DATE</th><th>QUALITY</th><th>FLOW</th>
                                <th>ENGAGEMENT</th><th>SILENCE</th><th>INTERRUPTS</th><th>OUTCOME</th>
                              </tr>
                            </thead>
                            <motion.tbody variants={rowStagger} initial="hidden" animate="show">
                              {clientInsights.slice(0, 50).map(r => (
                                <motion.tr key={r.call_id} className="god-row" variants={fadeUp} onClick={() => setCallRow(r)}>
                                  <td style={{ fontFamily: "'DM Mono'", fontSize: 11 }}>{r.call_id}</td>
                                  <td style={{ fontFamily: "'DM Mono'", fontSize: 11, whiteSpace: 'nowrap', color: 'var(--muted2)' }}>
                                    {r.start_timestamp ? new Date(r.start_timestamp).toLocaleDateString('en-AU', { day:'2-digit', month:'short', year:'numeric' }) : '—'}
                                  </td>
                                  <td><QualityBadge score={r.quality_score} grade={r.quality_grade} /></td>
                                  <td><span className={`flow-chip chip-${r.conversation_flow}`}>{r.conversation_flow || '—'}</span></td>
                                  <td style={{ fontFamily: "'DM Mono'", fontSize: 12 }}>{parseFloat(r.engagement_score || 0).toFixed(2)}</td>
                                  <td style={{ fontFamily: "'DM Mono'", fontSize: 12, color: 'var(--muted2)' }}>{(parseFloat(r.silence_ratio || 0) * 100).toFixed(1)}%</td>
                                  <td style={{ fontFamily: "'DM Mono'", fontSize: 12, color: 'var(--muted2)' }}>{r.interruption_count ?? '—'}</td>
                                  <td>
                                    {r.call_successful === true  && <span className="tag tag-success" style={{ fontSize: 10 }}>OK</span>}
                                    {r.call_successful === false && <span className="tag tag-fail"    style={{ fontSize: 10 }}>FAIL</span>}
                                    {r.call_successful == null   && <span style={{ color: 'var(--muted)', fontSize: 12 }}>—</span>}
                                  </td>
                                </motion.tr>
                              ))}
                            </motion.tbody>
                          </table>
                        </div>
                      </motion.div>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </>
          )}

          {/* ════════════════════ FEED ════════════════════ */}
          {tab === 'feed' && (
            <>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
                <div className="section-label" style={{ marginBottom: 0 }}>PLATFORM LIVE FEED</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <AnimatePresence>
                    {feedNewIds.size > 0 && (
                      <motion.span
                        initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }}
                        style={{ fontFamily:"'DM Mono'", fontSize: 11, color: '#22c55e', background: '#22c55e15', border: '1px solid #22c55e40', borderRadius: 6, padding: '4px 12px' }}
                      >
                        +{feedNewIds.size} new
                      </motion.span>
                    )}
                  </AnimatePresence>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontFamily: "'DM Mono'", fontSize: 10, letterSpacing: '0.06em' }}>
                    <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#22c55e', boxShadow: '0 0 6px #22c55e', display: 'inline-block', animation: 'pulse-green 2s infinite' }} />
                    <span style={{ color: '#22c55e' }}>LIVE</span>
                    <span style={{ color: 'var(--muted)', marginLeft: 8 }}>refresh in {feedCountdown}s</span>
                    {feedSync && <span style={{ color: 'var(--muted)' }}>· {feedSync.toLocaleTimeString('en-AU', { hour:'2-digit', minute:'2-digit', second:'2-digit' })}</span>}
                  </div>
                </div>
              </div>
              {feedLoad && <div className="loading-bar" />}
              <motion.div
                className="card"
                style={{ padding: 0, overflow: 'hidden' }}
                initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, ease: E }}
              >
                <div className="table-wrap" style={{ margin: 0 }}>
                  <table className="god-table">
                    <thead>
                      <tr>
                        <th style={{ width: 16 }}></th>
                        <th>STATUS</th><th>CLIENT</th><th>CALL ID</th><th>DIRECTION</th>
                        <th>WHEN</th><th>DURATION</th><th>QUALITY</th><th>EMOTION</th>
                        <th>FLOW</th><th>OUTCOME</th>
                      </tr>
                    </thead>
                    <motion.tbody variants={rowStagger} initial="hidden" animate="show">
                      {feedCalls.length === 0 ? (
                        <tr><td colSpan={11} style={{ textAlign: 'center', padding: 32, color: 'var(--muted)', fontFamily: "'DM Mono'", fontSize: 12 }}>
                          {feedLoad ? 'Loading…' : 'No calls yet'}
                        </td></tr>
                      ) : feedCalls.map(c => {
                        const isProcessing = c.processing_status === 'pending_audio'
                        const isFailed     = c.processing_status === 'failed'
                        const statusColor  = isFailed ? '#ef4444' : isProcessing ? '#fbbf24' : c.quality_score != null ? '#22c55e' : '#818cf8'
                        const statusLabel  = isFailed ? 'FAILED' : isProcessing ? 'PROCESSING' : c.quality_score != null ? 'COMPLETE' : 'INGESTED'
                        const isNew        = feedNewIds.has(c.call_id)
                        const gc           = GRADE_COLORS[c.quality_grade] || '#64748b'
                        const ec           = EMOTION_COLORS[c.dominant_emotion] || '#64748b'
                        const diff         = c.start_timestamp ? Date.now() - c.start_timestamp : null
                        const ago          = !diff ? '—' : diff < 30000 ? 'just now' : diff < 3600000 ? `${Math.floor(diff/60000)}m ago` : diff < 86400000 ? `${Math.floor(diff/3600000)}h ago` : new Date(c.start_timestamp).toLocaleDateString('en-AU',{day:'2-digit',month:'short'})
                        return (
                          <motion.tr
                            key={c.call_id}
                            className="god-row"
                            variants={fadeUp}
                            onClick={() => setCallRow(c)}
                            style={{ background: isNew ? '#22c55e06' : 'transparent', borderLeft: isNew ? '2px solid #22c55e40' : '2px solid transparent', transition: 'background 1s ease, border-color 1s ease' }}
                          >
                            <td style={{ paddingLeft: 12 }}>
                              <span style={{ display:'inline-block', width:7, height:7, borderRadius:'50%', background:statusColor, boxShadow:`0 0 5px ${statusColor}80`, animation: isProcessing ? 'pulse-green 1.2s infinite' : 'none' }} />
                            </td>
                            <td><span style={{ fontFamily:"'DM Mono'", fontSize:10, color:statusColor, letterSpacing:'0.06em' }}>{statusLabel}</span></td>
                            <td style={{ fontSize:12, fontWeight:700 }}>{c.client_name || c.client_id}</td>
                            <td style={{ fontFamily:"'DM Mono'", fontSize:11 }}>{c.call_id}</td>
                            <td>
                              {c.direction
                                ? <span className={`tag ${c.direction==='inbound'?'tag-green':'tag-purple'}`} style={{fontSize:10}}>{c.direction}</span>
                                : <span style={{color:'var(--muted)'}}>—</span>}
                            </td>
                            <td style={{ fontFamily:"'DM Mono'", fontSize:11, color:'var(--muted2)', whiteSpace:'nowrap' }}>{ago}</td>
                            <td style={{ fontFamily:"'DM Mono'", fontSize:11, color:'var(--muted2)' }}>{c.duration_ms ? `${Math.round(c.duration_ms/1000)}s` : '—'}</td>
                            <td>
                              {c.quality_score != null
                                ? <span style={{ fontFamily:"'DM Mono'", fontSize:11, fontWeight:700, color:gc }}>{c.quality_grade} <span style={{opacity:0.6,fontWeight:400}}>{c.quality_score}</span></span>
                                : <span style={{color:'var(--muted)',fontSize:12}}>—</span>}
                            </td>
                            <td>{c.dominant_emotion && EMOTION_COLORS[c.dominant_emotion] ? <span style={{fontFamily:"'DM Mono'",fontSize:11,color:ec}}>{c.dominant_emotion}</span> : <span style={{color:'var(--muted)',fontSize:12}}>—</span>}</td>
                            <td>{c.conversation_flow ? <span className={`flow-chip chip-${c.conversation_flow}`}>{c.conversation_flow}</span> : <span style={{color:'var(--muted)',fontSize:12}}>—</span>}</td>
                            <td>
                              {c.call_successful===true  && <span className="tag tag-success" style={{fontSize:10}}>OK</span>}
                              {c.call_successful===false && <span className="tag tag-fail"    style={{fontSize:10}}>FAIL</span>}
                              {c.call_successful==null   && <span style={{color:'var(--muted)',fontSize:12}}>—</span>}
                            </td>
                          </motion.tr>
                        )
                      })}
                    </motion.tbody>
                  </table>
                </div>
              </motion.div>
            </>
          )}

          {/* ════════════════════ USERS ════════════════════ */}
          {tab === 'users' && (
            <>
              <div className="section-label">USER MANAGEMENT</div>

              <motion.div
                className="card"
                style={{ marginBottom: 20 }}
                initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, ease: E }}
              >
                <div className="card-header">
                  <div>
                    <div className="card-title">Provision New User</div>
                    <div className="card-desc">create a client login or a new admin account</div>
                  </div>
                  <span className="tag tag-purple">PROVISION</span>
                </div>
                <form onSubmit={handleCreateUser} style={{ marginTop: 16 }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 160px', gap: 12, marginBottom: 12 }}>
                    <div>
                      <div style={{ fontFamily: "'DM Mono'", fontSize: 10, color: 'var(--muted)', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 6 }}>Email</div>
                      <input className="filter-search" type="email" placeholder="user@example.com" style={{ width: '100%' }}
                        value={createForm.email} onChange={e => setCreateForm(f => ({ ...f, email: e.target.value }))} required />
                    </div>
                    <div>
                      <div style={{ fontFamily: "'DM Mono'", fontSize: 10, color: 'var(--muted)', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 6 }}>Password</div>
                      <input className="filter-search" type="password" placeholder="••••••••" style={{ width: '100%' }}
                        value={createForm.password} onChange={e => setCreateForm(f => ({ ...f, password: e.target.value }))} required />
                    </div>
                    <div>
                      <div style={{ fontFamily: "'DM Mono'", fontSize: 10, color: 'var(--muted)', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 6 }}>Role</div>
                      <select className="filter-select" style={{ width: '100%' }} value={createForm.role}
                        onChange={e => setCreateForm(f => ({ ...f, role: e.target.value, client_id: '' }))}>
                        <option value="client">Client user</option>
                        <option value="heya_admin">Platform admin</option>
                      </select>
                    </div>
                  </div>
                  {createForm.role === 'client' && (
                    <div style={{ marginBottom: 16 }}>
                      <div style={{ fontFamily: "'DM Mono'", fontSize: 10, color: 'var(--muted)', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 6 }}>Assign Client</div>
                      <select className="filter-select" style={{ width: '100%', maxWidth: 340 }} value={createForm.client_id}
                        onChange={e => setCreateForm(f => ({ ...f, client_id: e.target.value }))} required>
                        <option value="">Select client…</option>
                        {clients.map(c => <option key={c.client_id} value={c.client_id}>{c.name}</option>)}
                      </select>
                    </div>
                  )}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <motion.button
                      type="submit"
                      className="export-btn export-btn-primary"
                      disabled={creating}
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.97 }}
                      style={{ minWidth: 140, fontWeight: 700 }}
                    >
                      {creating ? 'Provisioning…' : 'Create User →'}
                    </motion.button>
                    {createMsg.err && <span style={{ fontFamily:"'DM Mono'", fontSize:12, color:'var(--warn)' }}>{createMsg.err}</span>}
                    {createMsg.ok  && <span style={{ fontFamily:"'DM Mono'", fontSize:12, color:'var(--accent)' }}>{createMsg.ok}</span>}
                  </div>
                </form>
              </motion.div>

              {usersLoad && <div className="loading-bar" />}

              <motion.div
                className="card"
                style={{ padding: 0, overflow: 'hidden' }}
                initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.15, duration: 0.4, ease: E }}
              >
                <div className="table-wrap" style={{ margin: 0 }}>
                  <table className="god-table">
                    <thead>
                      <tr><th>EMAIL</th><th>ROLE</th><th>CLIENT</th><th>USER ID</th><th>CREATED</th><th></th></tr>
                    </thead>
                    <motion.tbody variants={rowStagger} initial="hidden" animate="show">
                      {users.length === 0 ? (
                        <tr><td colSpan={6} style={{ textAlign: 'center', padding: 28, color: 'var(--muted)', fontFamily: "'DM Mono'", fontSize: 12 }}>
                          {usersLoad ? 'Loading…' : 'No users found'}
                        </td></tr>
                      ) : users.map(u => (
                        <motion.tr key={u.user_id} className="god-row" variants={fadeUp}>
                          <td style={{ fontFamily: "'DM Mono'", fontSize: 12 }}>{u.email}</td>
                          <td>
                            <span className={`tag ${u.role === 'heya_admin' ? 'tag-purple' : 'tag-green'}`} style={{ fontSize: 10 }}>
                              {u.role === 'heya_admin' ? 'ADMIN' : 'CLIENT'}
                            </span>
                          </td>
                          <td style={{ fontFamily: "'DM Mono'", fontSize: 11, color: 'var(--muted2)' }}>{u.client_name || u.client_id || '—'}</td>
                          <td style={{ fontFamily: "'DM Mono'", fontSize: 10, color: 'var(--muted)', maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis' }}>{u.user_id}</td>
                          <td style={{ fontFamily: "'DM Mono'", fontSize: 11, color: 'var(--muted)' }}>
                            {u.created_at ? new Date(u.created_at).toLocaleDateString('en-AU', { day:'2-digit', month:'short', year:'numeric' }) : '—'}
                          </td>
                          <td>
                            <motion.button
                              className="export-btn"
                              disabled={deleting === u.user_id}
                              whileHover={{ borderColor: '#f87171', color: '#f87171' }}
                              whileTap={{ scale: 0.96 }}
                              style={{ fontSize: 10, padding: '3px 10px' }}
                              onClick={() => handleDeleteUser(u.user_id, u.email)}
                            >
                              {deleting === u.user_id ? '…' : 'Revoke'}
                            </motion.button>
                          </td>
                        </motion.tr>
                      ))}
                    </motion.tbody>
                  </table>
                </div>
              </motion.div>
            </>
          )}

        </motion.div>
      </AnimatePresence>

      {/* ── Call Detail Drawer ────────────────────────────────────────────────── */}
      <AnimatePresence>
        {callRow && (
          <>
            <motion.div
              className="drawer-overlay"
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={() => setCallRow(null)}
            />
            <motion.div
              className="drawer"
              initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }}
              transition={{ type: 'spring', damping: 30, stiffness: 280 }}
            >
              <div className="drawer-header">
                <div>
                  <div className="drawer-title">Call Detail</div>
                  <div className="drawer-id">{callRow.call_id}</div>
                </div>
                <button className="drawer-close" onClick={() => setCallRow(null)}>✕</button>
              </div>

              <div className="drawer-badges">
                <span className={`tag ${callRow.direction === 'inbound' ? 'tag-green' : 'tag-purple'}`}>{callRow.direction || '—'}</span>
                <span className={`flow-chip chip-${callRow.conversation_flow}`}>{callRow.conversation_flow || '—'} flow</span>
                {callRow.sentiment_trajectory && (
                  <span className={`traj traj-${callRow.sentiment_trajectory}`} style={{ fontSize: 13 }}>
                    {callRow.sentiment_trajectory === 'improving' ? '↑' : callRow.sentiment_trajectory === 'deteriorating' ? '↓' : '→'} {callRow.sentiment_trajectory}
                  </span>
                )}
                {callRow.quality_score != null && (() => {
                  const gc = GRADE_COLORS[callRow.quality_grade] || '#64748b'
                  return <span style={{ fontFamily:"'DM Mono'", fontSize:12, fontWeight:700, color:gc, background:gc+'18', border:`1px solid ${gc}40`, borderRadius:6, padding:'3px 9px' }}>Quality {callRow.quality_grade} · {callRow.quality_score}</span>
                })()}
              </div>

              {/* Audio Player */}
              <div className="drawer-section">
                <div className="drawer-section-label">Recording</div>
                <AudioPlayer callId={callRow.call_id} />
              </div>

              <div className="drawer-section">
                <div className="drawer-section-label">Engagement Score</div>
                <div style={{ display:'flex', alignItems:'center', gap:16 }}>
                  <div style={{ flex:1, background:'var(--surface2)', borderRadius:6, height:10, overflow:'hidden' }}>
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${Math.min(parseFloat(callRow.engagement_score)||0,100)}%` }}
                      transition={{ duration: 0.8, ease: E }}
                      style={{ height:'100%', background:'linear-gradient(90deg, var(--accent2), var(--accent))', borderRadius:6 }}
                    />
                  </div>
                  <span style={{ fontFamily:"'DM Mono'", fontSize:22, fontWeight:800, color:'var(--accent)', minWidth:48 }}>
                    {parseFloat(callRow.engagement_score||0).toFixed(2)}
                  </span>
                </div>
              </div>

              <div className="drawer-section">
                <div className="drawer-section-label">Talk Time Split</div>
                {(() => {
                  const a=parseFloat(callRow.agent_talk_time_sec)||0, c=parseFloat(callRow.customer_talk_time_sec)||0, s=parseFloat(callRow.total_silence_sec)||0, t=a+c+s||1
                  return (
                    <div className="talk-bars" style={{ gap:10 }}>
                      {[['Agent',a,'bar-agent','var(--accent2)'],['Customer',c,'bar-customer','var(--accent3)'],['Silence',s,'bar-silence','var(--muted)']].map(([label,sec,cls,color]) => (
                        <div className="talk-row" key={label}>
                          <div className="talk-meta">
                            <span className="talk-role" style={{ color }}>{label}</span>
                            <span className="talk-pct">{(sec/t*100).toFixed(1)}% · {sec.toFixed(1)}s</span>
                          </div>
                          <div className="bar-track">
                            <motion.div className={`bar-fill ${cls}`} initial={{ width: 0 }} animate={{ width: `${sec/t*100}%` }} transition={{ duration: 0.7, ease: E }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  )
                })()}
              </div>

              <div className="drawer-section">
                <div className="drawer-section-label">Acoustic Signals</div>
                <div className="drawer-metrics">
                  {[
                    ['Avg Pitch',      `${parseFloat(callRow.avg_pitch_hz||0).toFixed(1)} Hz`,          'var(--accent2)'],
                    ['Agent Pitch',    `${parseFloat(callRow.agent_avg_pitch_hz||0).toFixed(1)} Hz`,    'var(--accent2)'],
                    ['Customer Pitch', `${parseFloat(callRow.customer_avg_pitch_hz||0).toFixed(1)} Hz`, 'var(--accent3)'],
                    ['Avg Energy',     parseFloat(callRow.avg_energy||0).toFixed(4),                    'var(--accent)'],
                  ].map(([label, value, color]) => (
                    <div className="drawer-metric-row" key={label}>
                      <span className="drawer-metric-label">{label}</span>
                      <span className="drawer-metric-value" style={{ color }}>{value}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="drawer-section">
                <div className="drawer-section-label">Call Info</div>
                <div className="drawer-metrics">
                  {[
                    ['Date & Time', callRow.start_timestamp ? new Date(callRow.start_timestamp).toLocaleString('en-AU',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'}) : '—', 'var(--muted2)'],
                    ['Duration',    callRow.duration_ms ? `${Math.round(callRow.duration_ms/1000)}s` : '—', 'var(--muted2)'],
                    ['Outcome',     callRow.call_successful===true ? 'Successful' : callRow.call_successful===false ? 'Unsuccessful' : '—', callRow.call_successful ? 'var(--accent)' : 'var(--warn)'],
                    ['Sentiment',   callRow.user_sentiment || '—', 'var(--muted2)'],
                  ].map(([label, value, color]) => (
                    <div className="drawer-metric-row" key={label}>
                      <span className="drawer-metric-label">{label}</span>
                      <span className="drawer-metric-value" style={{ color, fontSize:11 }}>{value}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="drawer-section">
                <div className="drawer-section-label">Quality Signals</div>
                <div className="drawer-metrics">
                  {[
                    ['Silence Ratio', `${(parseFloat(callRow.silence_ratio||0)*100).toFixed(1)}%`, 'var(--accent3)'],
                    ['Interruptions', callRow.interruption_count??'—', 'var(--warn)'],
                    ['Hesitations',   callRow.hesitation_count??'—',   'var(--warn)'],
                    ['Total Turns',   callRow.total_turns??'—',         'var(--muted2)'],
                  ].map(([label, value, color]) => (
                    <div className="drawer-metric-row" key={label}>
                      <span className="drawer-metric-label">{label}</span>
                      <span className="drawer-metric-value" style={{ color }}>{value}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="drawer-section">
                <div className="drawer-section-label">Call Summary</div>
                {callDetailLoad ? <div className="drawer-loading">Loading...</div>
                  : callDetail?.call_summary ? <div className="call-summary-box">{callDetail.call_summary}</div>
                  : <div style={{ color:'var(--muted)', fontSize:12 }}>No summary available</div>}
              </div>

              <div className="drawer-section" style={{ borderBottom:'none' }}>
                <div className="drawer-section-label">Transcript</div>
                {callDetailLoad ? <div className="drawer-loading">Loading transcript...</div>
                  : callDetail?.transcript?.length > 0 ? (
                    <div className="transcript-scroll">
                      {callDetail.transcript.map(t => (
                        <div key={t.index} className={`tx-turn ${t.role==='user' ? 'tx-turn-user' : ''}`}>
                          <span className={`tx-role-tag ${t.role==='agent' ? 'tx-role-agent' : 'tx-role-user'}`}>{t.role==='agent' ? 'Agent' : 'Customer'}</span>
                          <div className="tx-bubble">
                            {t.content}
                            {t.emotion && t.emotion !== 'unknown' && <EmotionBadge emotion={t.emotion} score={t.emotion_score} />}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : <div style={{ color:'var(--muted)', fontSize:12 }}>No transcript available</div>}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  )
}
