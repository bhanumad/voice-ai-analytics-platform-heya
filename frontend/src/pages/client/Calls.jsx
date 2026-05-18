import { useState, useEffect, useMemo } from 'react'
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion'
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Cell, PieChart, Pie, Legend,
  AreaChart, Area,
} from 'recharts'
import { useClientData } from '../../hooks/useClientData'
import { useFilters } from '../../context/FilterContext'
import api from '../../api/apiClient'
import MotionDrawer from '../../components/MotionDrawer'
import AudioPlayer from '../../components/AudioPlayer'
import '../../App.css'

const TOPIC_COLORS = {
  booking:           '#6ee7b7',
  cancellation:      '#fb923c',
  complaint:         '#f87171',
  payment:           '#34d399',
  enquiry:           '#818cf8',
  technical_support: '#22d3ee',
  emergency:         '#ef4444',
  follow_up:         '#a78bfa',
  general:           '#64748b',
}

function TopicBadge({ topic }) {
  const color = TOPIC_COLORS[topic] || '#64748b'
  const label = topic?.replace('_', ' ') || '—'
  return (
    <span style={{
      fontFamily: "'DM Mono'", fontSize: 10, fontWeight: 600,
      color, background: color + '18', border: `1px solid ${color}40`,
      borderRadius: 5, padding: '2px 7px', whiteSpace: 'nowrap',
      textTransform: 'capitalize',
    }}>
      {label}
    </span>
  )
}

const EMOTION_META = {
  happy:      { color: '#22c55e' },
  sad:        { color: '#60a5fa' },
  angry:      { color: '#ef4444' },
  neutral:    { color: '#94a3b8' },
  fearful:    { color: '#fb923c' },
  disgusted:  { color: '#a3e635' },
  surprised:  { color: '#c084fc' },
}

function EmotionBadge({ emotion, score }) {
  const meta = EMOTION_META[emotion]
  if (!meta) return null
  return (
    <span className="emotion-badge" style={{ borderColor: meta.color + '40', color: meta.color }}>
      {emotion}
      {score != null && (
        <span style={{ opacity: 0.6, fontSize: 9, marginLeft: 3 }}>{Math.round(score * 100)}%</span>
      )}
    </span>
  )
}

async function downloadCSV(clientId) {
  const res = await api.get(`/export/csv/${clientId}`, { responseType: 'blob' })
  const url  = URL.createObjectURL(new Blob([res.data], { type: 'text/csv' }))
  const a    = document.createElement('a')
  a.href     = url
  a.download = `heya_calls_${clientId}_${new Date().toISOString().slice(0,10)}.csv`
  a.click()
  URL.revokeObjectURL(url)
}

async function openReport(clientId) {
  const res = await api.get(`/export/report/${clientId}`, { responseType: 'blob' })
  const url = URL.createObjectURL(new Blob([res.data], { type: 'text/html' }))
  window.open(url, '_blank')
}

export default function Calls() {
  const { insights, loading, clientId } = useClientData()
  const {
    dateFrom, setDateFrom, dateTo, setDateTo,
    filterFlow, setFilterFlow, filterDir, setFilterDir,
    filterTraj, setFilterTraj, filterTopic, setFilterTopic,
    clearFilters,
  } = useFilters()
  const [search,        setSearch]        = useState('')
  const [selected,      setSelected]      = useState(null)
  const [callDetail,    setCallDetail]    = useState(null)
  const [detailLoading, setDetailLoading] = useState(false)

  useEffect(() => {
    if (!selected || !clientId) { setCallDetail(null); return }
    setDetailLoading(true)
    api.get(`/call/${selected.call_id}`, { headers: { 'x-client-id': clientId } })
      .then(r => setCallDetail(r.data))
      .catch(() => setCallDetail(null))
      .finally(() => setDetailLoading(false))
  }, [selected, clientId])

  const filtered = insights.filter(r => {
    if (search && !r.call_id.toLowerCase().includes(search.toLowerCase())) return false
    if (filterFlow !== 'all' && r.conversation_flow     !== filterFlow) return false
    if (filterDir  !== 'all' && r.direction             !== filterDir)  return false
    if (filterTraj  !== 'all' && r.sentiment_trajectory !== filterTraj)  return false
    if (filterTopic !== 'all' && r.topic                !== filterTopic) return false
    if (dateFrom && r.start_timestamp) {
      if (r.start_timestamp < new Date(dateFrom).getTime()) return false
    }
    if (dateTo && r.start_timestamp) {
      // include the whole "to" day by adding 23:59:59
      if (r.start_timestamp > new Date(dateTo).getTime() + 86399999) return false
    }
    return true
  })

  const sorted = [...filtered].sort((a, b) =>
    (b.start_timestamp || 0) - (a.start_timestamp || 0)
  )

  // ── Chart data — derived from `filtered`, updates on every filter change ──
  const chartData = useMemo(() => {
    const hist = [
      { range: '0–20',   count: 0 },
      { range: '20–40',  count: 0 },
      { range: '40–60',  count: 0 },
      { range: '60–80',  count: 0 },
      { range: '80–100', count: 0 },
    ]
    const flowMap   = { smooth: 0, moderate: 0, poor: 0 }
    const trajMap   = { improving: 0, stable: 0, deteriorating: 0 }
    const outcomeMap = { successful: 0, unsuccessful: 0 }
    const timeMap   = {}

    filtered.forEach(r => {
      // engagement histogram
      const eng = parseFloat(r.engagement_score) || 0
      hist[Math.min(Math.floor(eng / 20), 4)].count++

      // flow
      if (r.conversation_flow in flowMap) flowMap[r.conversation_flow]++

      // trajectory
      if (r.sentiment_trajectory in trajMap) trajMap[r.sentiment_trajectory]++

      // outcome
      if (r.call_successful === true)  outcomeMap.successful++
      if (r.call_successful === false) outcomeMap.unsuccessful++

      // calls over time — bucket by YYYY-MM-DD
      if (r.start_timestamp) {
        const d   = new Date(r.start_timestamp)
        const key = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`
        if (!timeMap[key]) timeMap[key] = {
          dateKey: key,
          label: d.toLocaleDateString('en-AU', { day:'2-digit', month:'short' }),
          count: 0,
        }
        timeMap[key].count++
      }
    })

    const flowData = [
      { name: 'Smooth',   value: flowMap.smooth,   color: '#6ee7b7' },
      { name: 'Moderate', value: flowMap.moderate, color: '#fb923c' },
      { name: 'Poor',     value: flowMap.poor,     color: '#f87171' },
    ].filter(d => d.value > 0)

    const trajData = [
      { name: 'Improving',     value: trajMap.improving,     fill: '#6ee7b7' },
      { name: 'Stable',        value: trajMap.stable,        fill: '#818cf8' },
      { name: 'Deteriorating', value: trajMap.deteriorating, fill: '#f87171' },
    ]

    const outcomeData = [
      { name: 'Successful',   value: outcomeMap.successful,   fill: '#6ee7b7' },
      { name: 'Unsuccessful', value: outcomeMap.unsuccessful, fill: '#f87171' },
    ]

    const timeData = Object.values(timeMap).sort((a, b) => a.dateKey.localeCompare(b.dateKey))

    return { hist, flowData, trajData, outcomeData, timeData }
  }, [filtered])

  const TT = {
    contentStyle: { background: '#1a1a24', border: '1px solid #ffffff18', borderRadius: 8, fontSize: 12 },
    labelStyle:   { color: '#f1f5f9' },
    itemStyle:    { color: '#94a3b8' },
    cursor:       { fill: '#ffffff08' },
  }

  const filtersActive = search || filterFlow !== 'all' || filterDir !== 'all' ||
    filterTraj !== 'all' || filterTopic !== 'all' || dateFrom || dateTo

  return (
    <div>
      {loading && <div className="loading-bar" />}

      <div className="page-header">
        <div>
          <h2 className="page-title">Calls</h2>
          <div className="page-sub">{filtered.length} of {insights.length} calls shown</div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <motion.button className="export-btn" onClick={() => downloadCSV(clientId)}
            whileHover={{ scale: 1.04 }} whileTap={{ scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 400, damping: 20 }}>
            ↓ Export CSV
          </motion.button>
          <motion.button className="export-btn export-btn-primary" onClick={() => openReport(clientId)}
            whileHover={{ scale: 1.04 }} whileTap={{ scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 400, damping: 20 }}>
            ↗ PDF Report
          </motion.button>
        </div>
      </div>

      {/* Filter bar */}
      <div className="filter-bar">
        <input
          className="filter-search"
          placeholder="Search call ID..."
          value={search}
          onChange={e => setSearch(e.target.value)}
        />
        <select className="filter-select" value={filterFlow} onChange={e => setFilterFlow(e.target.value)}>
          <option value="all">All flows</option>
          <option value="smooth">Smooth</option>
          <option value="moderate">Moderate</option>
          <option value="poor">Poor</option>
        </select>
        <select className="filter-select" value={filterDir} onChange={e => setFilterDir(e.target.value)}>
          <option value="all">All directions</option>
          <option value="inbound">Inbound</option>
          <option value="outbound">Outbound</option>
        </select>
        <select className="filter-select" value={filterTraj} onChange={e => setFilterTraj(e.target.value)}>
          <option value="all">All trajectories</option>
          <option value="improving">↑ Improving</option>
          <option value="stable">→ Stable</option>
          <option value="deteriorating">↓ Deteriorating</option>
        </select>
        <select className="filter-select" value={filterTopic} onChange={e => setFilterTopic(e.target.value)}>
          <option value="all">All topics</option>
          <option value="booking">Booking</option>
          <option value="cancellation">Cancellation</option>
          <option value="complaint">Complaint</option>
          <option value="payment">Payment</option>
          <option value="enquiry">Enquiry</option>
          <option value="technical_support">Technical Support</option>
          <option value="emergency">Emergency</option>
          <option value="follow_up">Follow Up</option>
          <option value="general">General</option>
        </select>
        <div className="filter-date-group">
          <label className="filter-date-label">From</label>
          <input
            type="date"
            className="filter-date"
            value={dateFrom}
            onChange={e => setDateFrom(e.target.value)}
          />
        </div>
        <div className="filter-date-group">
          <label className="filter-date-label">To</label>
          <input
            type="date"
            className="filter-date"
            value={dateTo}
            onChange={e => setDateTo(e.target.value)}
          />
        </div>
        {(search || filterFlow !== 'all' || filterDir !== 'all' || filterTraj !== 'all' || filterTopic !== 'all' || dateFrom || dateTo) && (
          <motion.button className="filter-clear" onClick={() => { setSearch(''); clearFilters() }}
            whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.95 }}
            initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }}
            transition={{ type: 'spring', stiffness: 400, damping: 22 }}>
            Clear all
          </motion.button>
        )}
      </div>

      {/* Filter charts — live stats for the filtered subset */}
      <AnimatePresence mode="wait">
        <motion.div
          key={filtered.length + String(filtersActive)}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22, ease: 'easeOut' }}
        >
          {/* Filter summary strip */}
          <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom: 12 }}>
            <div style={{ fontFamily:"'DM Mono'", fontSize: 11, color: 'var(--muted)', letterSpacing: '0.04em' }}>
              {filtersActive
                ? <><span style={{ color:'var(--accent2)', fontWeight:700 }}>{filtered.length}</span> of {insights.length} calls · filtered view</>
                : <><span style={{ color:'var(--muted2)', fontWeight:700 }}>{filtered.length}</span> calls · all data</>
              }
            </div>
            {filtersActive && (
              <span style={{ fontFamily:"'DM Mono'", fontSize:10, color:'var(--accent3)', background:'#fb923c12', border:'1px solid #fb923c30', borderRadius:5, padding:'2px 9px' }}>
                FILTERED
              </span>
            )}
          </div>

          {filtered.length > 0 && (
            <div className="chart-grid" style={{ marginBottom: 8 }}>

              {/* Engagement distribution */}
              <div className="card">
                <div className="card-header">
                  <div>
                    <div className="card-title">Engagement Distribution</div>
                    <div className="card-desc">score buckets for filtered calls</div>
                  </div>
                  <span className="tag tag-purple">HISTOGRAM</span>
                </div>
                <div className="chart-wrap">
                  <ResponsiveContainer width="100%" height={180}>
                    <BarChart data={chartData.hist} margin={{ top:4, right:8, left:-24, bottom:0 }}>
                      <defs>
                        <linearGradient id="eng-grad-calls" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%"   stopColor="#818cf8"/>
                          <stop offset="100%" stopColor="#6ee7b7" stopOpacity={0.6}/>
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#ffffff08"/>
                      <XAxis dataKey="range" tick={{ fill:'#64748b', fontSize:10 }}/>
                      <YAxis allowDecimals={false} tick={{ fill:'#64748b', fontSize:10 }}/>
                      <Tooltip {...TT} formatter={v => [v, 'calls']}/>
                      <Bar dataKey="count" fill="url(#eng-grad-calls)" radius={[4,4,0,0]}/>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Calls over time */}
              <div className="card">
                <div className="card-header">
                  <div>
                    <div className="card-title">Calls Over Time</div>
                    <div className="card-desc">daily volume for filtered calls</div>
                  </div>
                  <span className="tag tag-green">TIMELINE</span>
                </div>
                <div className="chart-wrap">
                  {chartData.timeData.length > 1 ? (
                    <ResponsiveContainer width="100%" height={180}>
                      <AreaChart data={chartData.timeData} margin={{ top:4, right:8, left:-24, bottom:0 }}>
                        <defs>
                          <linearGradient id="time-grad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%"   stopColor="#6ee7b7" stopOpacity={0.4}/>
                            <stop offset="100%" stopColor="#6ee7b7" stopOpacity={0}/>
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="#ffffff08"/>
                        <XAxis dataKey="label" tick={{ fill:'#64748b', fontSize:10 }} interval="preserveStartEnd"/>
                        <YAxis allowDecimals={false} tick={{ fill:'#64748b', fontSize:10 }}/>
                        <Tooltip {...TT} formatter={v => [v, 'calls']}/>
                        <Area type="monotone" dataKey="count" stroke="#6ee7b7" strokeWidth={2} fill="url(#time-grad)"/>
                      </AreaChart>
                    </ResponsiveContainer>
                  ) : (
                    <div style={{ height:180, display:'flex', alignItems:'center', justifyContent:'center', color:'var(--muted)', fontSize:12 }}>
                      {chartData.timeData.length === 1
                        ? `All ${filtered.length} calls on ${chartData.timeData[0].label}`
                        : 'No timestamp data'}
                    </div>
                  )}
                </div>
              </div>

              {/* Flow breakdown */}
              <div className="card">
                <div className="card-header">
                  <div>
                    <div className="card-title">Call Flow</div>
                    <div className="card-desc">smooth / moderate / poor</div>
                  </div>
                  <span className="tag tag-green">FLOW</span>
                </div>
                <div className="chart-wrap">
                  <ResponsiveContainer width="100%" height={180}>
                    <PieChart>
                      <Pie data={chartData.flowData} cx="50%" cy="50%" innerRadius={46} outerRadius={70} dataKey="value" paddingAngle={3}>
                        {chartData.flowData.map((d, i) => <Cell key={i} fill={d.color}/>)}
                      </Pie>
                      <Tooltip {...TT} formatter={(v, name) => [v + ' calls', name]}/>
                      <Legend iconSize={8} formatter={v => <span style={{ color:'#94a3b8', fontSize:10 }}>{v}</span>}/>
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Trajectory + Outcome */}
              <div className="card">
                <div className="card-header">
                  <div>
                    <div className="card-title">Trajectory &amp; Outcome</div>
                    <div className="card-desc">sentiment trend + call success</div>
                  </div>
                  <span className="tag tag-purple">BREAKDOWN</span>
                </div>
                <div className="chart-wrap">
                  <ResponsiveContainer width="100%" height={180}>
                    <BarChart
                      data={[
                        ...chartData.trajData,
                        { name: '', value: 0, fill: 'transparent' },
                        ...chartData.outcomeData,
                      ]}
                      margin={{ top:4, right:8, left:-24, bottom:0 }}
                      layout="vertical"
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#ffffff08" horizontal={false}/>
                      <XAxis type="number" allowDecimals={false} tick={{ fill:'#64748b', fontSize:10 }}/>
                      <YAxis type="category" dataKey="name" tick={{ fill:'#94a3b8', fontSize:10 }} width={80}/>
                      <Tooltip {...TT} formatter={v => [v, 'calls']}/>
                      <Bar dataKey="value" radius={[0,4,4,0]}>
                        {[...chartData.trajData, { fill:'transparent' }, ...chartData.outcomeData].map((d, i) => (
                          <Cell key={i} fill={d.fill || 'transparent'}/>
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

            </div>
          )}
        </motion.div>
      </AnimatePresence>

      {/* Call table */}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="table-wrap" style={{ margin: 0 }}>
          <table>
            <thead>
              <tr>
                <th>Call ID</th>
                <th>Date &amp; Time</th>
                <th>Duration</th>
                <th>Direction</th>
                <th>Flow</th>
                <th>Trajectory</th>
                <th>Topic</th>
                <th>Engagement</th>
                <th>Silence</th>
                <th>Interruptions</th>
                <th>Quality</th>
                <th>Outcome</th>
              </tr>
            </thead>
            <tbody>
              {sorted.length === 0 ? (
                <tr><td colSpan={12} style={{ textAlign: 'center', padding: 24, color: 'var(--muted)' }}>
                  {loading ? 'Loading...' : 'No calls match your filters'}
                </td></tr>
              ) : sorted.map(r => {
                const gradeColor = { A: '#22c55e', B: '#6ee7b7', C: '#fbbf24', D: '#fb923c', F: '#ef4444' }[r.quality_grade] || '#64748b'
                return (
                <motion.tr key={r.call_id} onClick={() => setSelected(r)}
                  style={{ cursor: 'pointer' }}
                  whileHover={{ backgroundColor: '#ffffff06' }}
                  transition={{ duration: 0.12 }}>
                  <td style={{ fontFamily: "'DM Mono'", fontSize: 11 }}>{r.call_id}</td>
                  <td style={{ fontFamily: "'DM Mono'", fontSize: 11, whiteSpace: 'nowrap' }}>
                    {r.start_timestamp
                      ? new Date(r.start_timestamp).toLocaleString('en-AU', { day:'2-digit', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit' })
                      : '—'}
                  </td>
                  <td style={{ fontFamily: "'DM Mono'", fontSize: 11 }}>
                    {r.duration_ms ? `${Math.round(r.duration_ms / 1000)}s` : '—'}
                  </td>
                  <td>
                    <span className={`tag ${r.direction === 'inbound' ? 'tag-green' : 'tag-purple'}`} style={{ fontSize: 10 }}>
                      {r.direction || '—'}
                    </span>
                  </td>
                  <td><span className={`flow-chip chip-${r.conversation_flow}`}>{r.conversation_flow || '—'}</span></td>
                  <td>
                    <span className={`traj traj-${r.sentiment_trajectory}`}>
                      {r.sentiment_trajectory === 'improving' ? '↑' : r.sentiment_trajectory === 'deteriorating' ? '↓' : r.sentiment_trajectory === 'stable' ? '→' : '—'}
                      {r.sentiment_trajectory ? ` ${r.sentiment_trajectory}` : ''}
                    </span>
                  </td>
                  <td>
                    {r.topic
                      ? <TopicBadge topic={r.topic} />
                      : <span style={{ color:'var(--muted)', fontSize:12 }}>—</span>}
                  </td>
                  <td>
                    <div className="eng-bar">
                      <div className="eng-mini">
                        <div className="eng-mini-fill" style={{ width: `${Math.min(parseFloat(r.engagement_score) || 0, 100)}%` }} />
                      </div>
                      <span style={{ fontFamily: "'DM Mono'", fontSize: 12 }}>{parseFloat(r.engagement_score || 0).toFixed(1)}</span>
                    </div>
                  </td>
                  <td style={{ fontFamily: "'DM Mono'", fontSize: 12 }}>{(parseFloat(r.silence_ratio || 0) * 100).toFixed(1)}%</td>
                  <td style={{ fontFamily: "'DM Mono'", fontSize: 12 }}>{r.interruption_count ?? '—'}</td>
                  <td>
                    {r.quality_score != null ? (
                      <span style={{
                        display: 'inline-flex', alignItems: 'center', gap: 4,
                        fontFamily: "'DM Mono'", fontSize: 11, fontWeight: 700,
                        color: gradeColor,
                        background: gradeColor + '18',
                        border: `1px solid ${gradeColor}40`,
                        borderRadius: 6, padding: '2px 7px',
                      }}>
                        {r.quality_grade} <span style={{ opacity: 0.7, fontWeight: 400 }}>{r.quality_score}</span>
                      </span>
                    ) : <span style={{ color: 'var(--muted)', fontSize: 12 }}>—</span>}
                  </td>
                  <td>
                    {r.call_successful === true  && <span className="tag tag-success" style={{ fontSize: 10 }}>Successful</span>}
                    {r.call_successful === false && <span className="tag tag-fail"    style={{ fontSize: 10 }}>Unsuccessful</span>}
                    {r.call_successful == null   && <span style={{ color: 'var(--muted)', fontSize: 12 }}>—</span>}
                  </td>
                </motion.tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Detail Drawer */}
      <MotionDrawer open={!!selected} onClose={() => setSelected(null)}>{() => <>
            <div className="drawer-header">
              <div>
                <div className="drawer-title">Call Detail</div>
                <div className="drawer-id">{selected.call_id}</div>
              </div>
              <button className="drawer-close" onClick={() => setSelected(null)}>✕</button>
            </div>
            <div className="drawer-badges">
              <span className={`tag ${selected.direction === 'inbound' ? 'tag-green' : 'tag-purple'}`}>{selected.direction || '—'}</span>
              <span className={`flow-chip chip-${selected.conversation_flow}`}>{selected.conversation_flow || '—'} flow</span>
              {selected.sentiment_trajectory && (
                <span className={`traj traj-${selected.sentiment_trajectory}`} style={{ fontSize: 13 }}>
                  {selected.sentiment_trajectory === 'improving' ? '↑' : selected.sentiment_trajectory === 'deteriorating' ? '↓' : '→'} {selected.sentiment_trajectory}
                </span>
              )}
              {selected.quality_score != null && (() => {
                const gc = { A: '#22c55e', B: '#6ee7b7', C: '#fbbf24', D: '#fb923c', F: '#ef4444' }[selected.quality_grade] || '#64748b'
                return (
                  <span style={{ fontFamily:"'DM Mono'", fontSize:12, fontWeight:700, color:gc, background:gc+'18', border:`1px solid ${gc}40`, borderRadius:6, padding:'3px 9px' }}>
                    Quality {selected.quality_grade} · {selected.quality_score}
                  </span>
                )
              })()}
            </div>
            <div className="drawer-section">
              <div className="drawer-section-label">Engagement Score</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                <div style={{ flex: 1, background: 'var(--surface2)', borderRadius: 6, height: 10, overflow: 'hidden' }}>
                  <div style={{ width: `${Math.min(parseFloat(selected.engagement_score) || 0, 100)}%`, height: '100%', background: 'linear-gradient(90deg, var(--accent2), var(--accent))', borderRadius: 6 }} />
                </div>
                <span style={{ fontFamily: "'DM Mono'", fontSize: 20, fontWeight: 800, color: 'var(--accent)', minWidth: 48 }}>
                  {parseFloat(selected.engagement_score || 0).toFixed(1)}
                </span>
              </div>
            </div>
            <div className="drawer-section">
              <div className="drawer-section-label">Talk Time Split</div>
              {(() => {
                const a = parseFloat(selected.agent_talk_time_sec) || 0
                const c = parseFloat(selected.customer_talk_time_sec) || 0
                const s = parseFloat(selected.total_silence_sec) || 0
                const t = a + c + s || 1
                return (
                  <div className="talk-bars" style={{ gap: 10 }}>
                    {[
                      { label: 'Agent', sec: a, pct: a/t*100, cls: 'bar-agent', color: 'var(--accent2)' },
                      { label: 'Customer', sec: c, pct: c/t*100, cls: 'bar-customer', color: 'var(--accent3)' },
                      { label: 'Silence', sec: s, pct: s/t*100, cls: 'bar-silence', color: 'var(--muted)' },
                    ].map(({ label, sec, pct, cls, color }) => (
                      <div className="talk-row" key={label}>
                        <div className="talk-meta">
                          <span className="talk-role" style={{ color }}>{label}</span>
                          <span className="talk-pct">{pct.toFixed(1)}% · {sec.toFixed(1)}s</span>
                        </div>
                        <div className="bar-track"><div className={`bar-fill ${cls}`} style={{ width: `${pct}%` }} /></div>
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
                  { label: 'Avg Pitch',      value: `${parseFloat(selected.avg_pitch_hz || 0).toFixed(1)} Hz`,          color: 'var(--accent2)' },
                  { label: 'Agent Pitch',    value: `${parseFloat(selected.agent_avg_pitch_hz || 0).toFixed(1)} Hz`,    color: 'var(--accent2)' },
                  { label: 'Customer Pitch', value: `${parseFloat(selected.customer_avg_pitch_hz || 0).toFixed(1)} Hz`, color: 'var(--accent3)' },
                  { label: 'Avg Energy',     value: parseFloat(selected.avg_energy || 0).toFixed(4),                    color: 'var(--accent)' },
                ].map(({ label, value, color }) => (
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
                <div className="drawer-metric-row">
                  <span className="drawer-metric-label">Date &amp; Time</span>
                  <span className="drawer-metric-value" style={{ color: 'var(--muted2)', fontSize: 11 }}>
                    {selected.start_timestamp
                      ? new Date(selected.start_timestamp).toLocaleString('en-AU', { day:'2-digit', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit' })
                      : '—'}
                  </span>
                </div>
                <div className="drawer-metric-row">
                  <span className="drawer-metric-label">Duration</span>
                  <span className="drawer-metric-value" style={{ color: 'var(--muted2)' }}>
                    {selected.duration_ms ? `${Math.round(selected.duration_ms / 1000)}s` : '—'}
                  </span>
                </div>
                <div className="drawer-metric-row">
                  <span className="drawer-metric-label">Outcome</span>
                  <span className="drawer-metric-value" style={{ color: selected.call_successful ? 'var(--accent)' : 'var(--warn)' }}>
                    {selected.call_successful === true ? 'Successful' : selected.call_successful === false ? 'Unsuccessful' : '—'}
                  </span>
                </div>
                <div className="drawer-metric-row">
                  <span className="drawer-metric-label">Sentiment</span>
                  <span className="drawer-metric-value" style={{ color: 'var(--muted2)' }}>
                    {selected.user_sentiment || '—'}
                  </span>
                </div>
              </div>
            </div>
            <div className="drawer-section">
              <div className="drawer-section-label">Quality</div>
              <div className="drawer-metrics">
                {[
                  { label: 'Silence Ratio',  value: `${(parseFloat(selected.silence_ratio || 0)*100).toFixed(1)}%`, color: 'var(--accent3)' },
                  { label: 'Interruptions',  value: selected.interruption_count ?? '—',                              color: 'var(--warn)' },
                  { label: 'Hesitations',    value: selected.hesitation_count ?? '—',                                color: 'var(--warn)' },
                  { label: 'Total Turns',    value: selected.total_turns ?? '—',                                     color: 'var(--muted2)' },
                ].map(({ label, value, color }) => (
                  <div className="drawer-metric-row" key={label}>
                    <span className="drawer-metric-label">{label}</span>
                    <span className="drawer-metric-value" style={{ color }}>{value}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Audio Player */}
            <div className="drawer-section">
              <div className="drawer-section-label">Recording</div>
              <AudioPlayer callId={selected.call_id} />
            </div>

            {/* Call Summary */}
            <div className="drawer-section">
              <div className="drawer-section-label">Call Summary</div>
              {detailLoading ? (
                <div className="drawer-loading">Loading summary...</div>
              ) : callDetail?.call_summary ? (
                <div className="call-summary-box">{callDetail.call_summary}</div>
              ) : (
                <div style={{ color: 'var(--muted)', fontSize: 12 }}>No summary available</div>
              )}
            </div>

            {/* Transcript */}
            <div className="drawer-section" style={{ borderBottom: 'none' }}>
              <div className="drawer-section-label">Transcript</div>
              {detailLoading ? (
                <div className="drawer-loading">Loading transcript...</div>
              ) : callDetail?.transcript?.length > 0 ? (
                <div className="transcript-scroll">
                  {callDetail.transcript.map(t => (
                    <div key={t.index} className={`tx-turn ${t.role === 'user' ? 'tx-turn-user' : ''}`}>
                      <span className={`tx-role-tag ${t.role === 'agent' ? 'tx-role-agent' : 'tx-role-user'}`}>
                        {t.role === 'agent' ? 'Agent' : 'Customer'}
                      </span>
                      <div className="tx-bubble">
                        {t.content}
                        {t.emotion && t.emotion !== 'unknown' && (
                          <EmotionBadge emotion={t.emotion} score={t.emotion_score} />
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div style={{ color: 'var(--muted)', fontSize: 12 }}>No transcript available</div>
              )}
            </div>
      </>}</MotionDrawer>
    </div>
  )
}
