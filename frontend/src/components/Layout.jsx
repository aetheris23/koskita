import React, { useEffect, useState } from 'react'
import { NavLink, Link, Outlet, useLocation } from 'react-router-dom'
import { ErrorBoundary, Icon } from './ui'
import { api } from '../api'

const MENU = [
  { to: '/dashboard', label: 'Dashboard', icon: 'home' },
  { to: '/kamar', label: 'Kamar', icon: 'grid' },
  { to: '/penghuni', label: 'Penghuni', icon: 'users' },
  { to: '/tagihan', label: 'Tagihan', icon: 'receipt' },
  { to: '/meteran', label: 'Listrik & Air', icon: 'zap' },
  { to: '/pengingat', label: 'Pengingat', icon: 'bell' },
  { to: '/laporan', label: 'Laporan', icon: 'chart' },
  { to: '/pengaturan', label: 'Pengaturan', icon: 'settings' },
]

export default function Layout() {
  const [drawer, setDrawer] = useState(false)
  const [n, setN] = useState(0)
  const loc = useLocation()

  useEffect(() => {
    setDrawer(false)
    api.get('/pengingat').then((r) => setN(r.data.items.length)).catch(() => {})
  }, [loc.pathname])

  const nama = localStorage.getItem('nama') || 'Pemilik'
  const title = MENU.find((m) => loc.pathname.startsWith(m.to))?.label || 'Dashboard'
  const logout = () => {
    localStorage.removeItem('token'); localStorage.removeItem('nama')
    window.location.href = '/login'
  }

  return (
    <div className="app">
      <aside className={`sidebar ${drawer ? 'open' : ''}`}>
        <div className="brand">
          <div className="brand-mark"><Icon name="home" size={20} /></div>
          <div>
            <div className="brand-name">KosKita</div>
            <div className="brand-sub">Manajemen Kos</div>
          </div>
        </div>
        <nav>
          {MENU.map((m) => (
            <NavLink key={m.to} to={m.to} className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
              <Icon name={m.icon} /><span>{m.label}</span>
              {m.to === '/pengingat' && n > 0 && <span className="nav-badge">{n}</span>}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-foot">
          <button className="nav-item" onClick={logout}><Icon name="logout" /><span>Keluar</span></button>
        </div>
      </aside>
      {drawer && <div className="scrim" onClick={() => setDrawer(false)} />}

      <div className="main">
        <header className="topbar">
          <button className="icon-btn menu-btn" onClick={() => setDrawer(true)}><Icon name="menu" /></button>
          <h2 className="topbar-title">{title}</h2>
          <div className="topbar-right">
            <span className="date-chip">
              {new Date().toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' })}
            </span>
            <Link to="/pengingat" className="icon-btn bell">
              <Icon name="bell" />{n > 0 && <span className="dot">{n}</span>}
            </Link>
            <div className="user-chip">
              <div className="avatar">{nama[0]?.toUpperCase()}</div>
              <span>{nama}</span>
            </div>
          </div>
        </header>
        <main className="content"><ErrorBoundary><Outlet /></ErrorBoundary></main>
      </div>
    </div>
  )
}