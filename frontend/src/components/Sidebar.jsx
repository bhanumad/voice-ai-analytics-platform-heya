import { NavLink, useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { useAuth } from '../context/AuthContext'
import { useClientData } from '../hooks/useClientData'
import { useTheme } from '../context/ThemeContext'
import './Sidebar.css'

// ── Nav sections — Mosaic-style grouped navigation ──────────────────────────
const NAV_SECTIONS = [
  {
    label: 'Overview',
    items: [
      { to: '/dashboard',          label: 'Home',          end: true, icon: IcoHome },
      { to: '/dashboard/calls',    label: 'Calls',                    icon: IcoPhone },
    ],
  },
  {
    label: 'Intelligence',
    items: [
      { to: '/dashboard/insights', label: 'Audio Insights',           icon: IcoWaveform },
      { to: '/dashboard/trends',   label: 'Trends',                   icon: IcoTrendUp },
      { to: '/dashboard/agent',    label: 'Agent Analysis',           icon: IcoUsers },
    ],
  },
  {
    label: 'Tools',
    items: [
      { to: '/dashboard/chat',     label: 'Ask Your Data',            icon: IcoSparkle },
      { to: '/dashboard/search',   label: 'Search',                   icon: IcoSearch },
    ],
  },
]

const CLIENT_DISPLAY_NAMES = {
  'client_heya_001': 'Artel Apartments',
  'client_heya_002': 'MVAA Legal',
}

// ── SVG icons (16×16 Lucide-style) ──────────────────────────────────────────
function IcoMic() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" style={{ width: '100%', height: '100%' }}>
      <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/>
      <path d="M19 10v2a7 7 0 0 1-14 0v-2"/>
      <line x1="12" x2="12" y1="19" y2="22"/>
    </svg>
  )
}
function IcoHome() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" style={{ width: '100%', height: '100%' }}>
      <path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>
      <polyline points="9 22 9 12 15 12 15 22"/>
    </svg>
  )
}
function IcoPhone() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" style={{ width: '100%', height: '100%' }}>
      <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07A19.5 19.5 0 0 1 4.69 12a19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 3.62 1.2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L7.91 8.81a16 16 0 0 0 6.29 6.29l1.46-1.45a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z"/>
    </svg>
  )
}
function IcoWaveform() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" style={{ width: '100%', height: '100%' }}>
      <path d="M2 12h2m4-6v12m4-9v6m4-9v12m4-6h2"/>
    </svg>
  )
}
function IcoTrendUp() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" style={{ width: '100%', height: '100%' }}>
      <polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/>
      <polyline points="16 7 22 7 22 13"/>
    </svg>
  )
}
function IcoUsers() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" style={{ width: '100%', height: '100%' }}>
      <path d="M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3z"/>
      <path d="M8 11c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3z"/>
      <path d="M22 20c0-3.31-2.69-5-6-5s-6 1.69-6 5"/>
      <path d="M6 20c0-2.21 1.79-4 4-4"/>
    </svg>
  )
}
function IcoSparkle() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" style={{ width: '100%', height: '100%' }}>
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
      <line x1="9" y1="10" x2="15" y2="10"/>
      <line x1="12" y1="7" x2="12" y2="13"/>
    </svg>
  )
}
function IcoSearch() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" style={{ width: '100%', height: '100%' }}>
      <circle cx="11" cy="11" r="8"/>
      <line x1="21" y1="21" x2="16.65" y2="16.65"/>
    </svg>
  )
}
function IcoSun() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" style={{ width: '100%', height: '100%' }}>
      <circle cx="12" cy="12" r="5"/>
      <line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/>
      <line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/>
      <line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/>
      <line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>
    </svg>
  )
}
function IcoMoon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" style={{ width: '100%', height: '100%' }}>
      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>
    </svg>
  )
}
function IcoLogOut() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" style={{ width: '100%', height: '100%' }}>
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>
      <polyline points="16 17 21 12 16 7"/>
      <line x1="21" y1="12" x2="9" y2="12"/>
    </svg>
  )
}

// ── Animation variants ───────────────────────────────────────────────────────
const navItem = {
  hidden: { opacity: 0, x: -10 },
  show:   { opacity: 1, x: 0, transition: { duration: 0.18, ease: 'easeOut' } },
}

export default function Sidebar() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const { lastUpdated, stats } = useClientData()
  const { theme, toggleTheme } = useTheme()

  function handleLogout() { logout(); navigate('/login') }

  const clientName = user?.name
    || CLIENT_DISPLAY_NAMES[user?.client_id]
    || user?.client_id
    || 'Client'

  const pendingAudio = stats?.pending_audio || 0

  function formatTime(d) {
    return d?.toLocaleTimeString('en-AU', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) ?? null
  }

  return (
    <motion.aside
      className="sidebar"
      initial={{ x: -20, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
    >
      {/* Logo */}
      <div className="sb-logo">
        <motion.div
          className="sb-logo-mark"
          whileHover={{ scale: 1.06 }}
          transition={{ type: 'spring', stiffness: 400, damping: 20 }}
        >
          <IcoMic />
        </motion.div>
        <div>
          <div className="sb-logo-text">Heya AI</div>
          <div className="sb-logo-sub">Voice Analytics</div>
        </div>
      </div>

      {/* Client status */}
      <div className="sb-client">
        <div className="sb-client-dot" />
        <div className="sb-client-name">{clientName}</div>
      </div>

      {lastUpdated && (
        <div className="sb-live">
          <span className="sb-live-dot" />
          <span className="sb-live-text">Live · {formatTime(lastUpdated)}</span>
        </div>
      )}

      {pendingAudio > 0 && (
        <motion.div
          className="sb-pending"
          initial={{ opacity: 0, scale: 0.92 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ type: 'spring', stiffness: 320, damping: 22 }}
        >
          <span className="sb-pending-dot" />
          <span className="sb-pending-text">{pendingAudio} calls processing</span>
        </motion.div>
      )}

      {/* Nav sections — Mosaic grouped style */}
      <nav className="sb-nav">
        {NAV_SECTIONS.map((section, si) => (
          <div key={section.label}>
            <div className="sb-group-label">{section.label}</div>
            <motion.div
              initial="hidden"
              animate="show"
              variants={{ hidden: {}, show: { transition: { staggerChildren: 0.04, delayChildren: si * 0.06 + 0.08 } } }}
            >
              {section.items.map(({ to, label, end, icon: Icon }) => (
                <motion.div key={to} variants={navItem}>
                  <NavLink
                    to={to}
                    end={end}
                    className={({ isActive }) => `sb-link ${isActive ? 'active' : ''}`}
                  >
                    <span className="sb-icon"><Icon /></span>
                    <span className="sb-label">{label}</span>
                  </NavLink>
                </motion.div>
              ))}
            </motion.div>
          </div>
        ))}
      </nav>

      {/* Bottom: theme + sign out */}
      <div className="sb-bottom">
        <motion.button
          className="sb-theme-btn"
          onClick={toggleTheme}
          whileTap={{ scale: 0.97 }}
          title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
          aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
        >
          <span className="sb-theme-icon">{theme === 'dark' ? <IcoSun /> : <IcoMoon />}</span>
          <span>{theme === 'dark' ? 'Light mode' : 'Dark mode'}</span>
        </motion.button>

        <motion.button
          className="sb-signout"
          onClick={handleLogout}
          whileTap={{ scale: 0.97 }}
          aria-label="Sign out"
        >
          <span className="sb-theme-icon"><IcoLogOut /></span>
          <span>Sign out</span>
        </motion.button>
      </div>
    </motion.aside>
  )
}
