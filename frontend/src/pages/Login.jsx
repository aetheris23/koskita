import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, errMsg } from '../api'
import { Icon } from '../components/ui'

const FITUR = [
  { icon: 'receipt', teks: 'Tagihan bulanan dibuat otomatis untuk semua penghuni' },
  { icon: 'bell', teks: 'Pengingat pembayaran, bisa langsung dikirim via WhatsApp' },
  { icon: 'zap', teks: 'Pencatatan meteran listrik & air per kamar' },
  { icon: 'chart', teks: 'Laporan pemasukan pemilik, siap ekspor CSV' },
]

export default function Login() {
  const [u, setU] = useState('')
  const [p, setP] = useState('')
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(false)
  const nav = useNavigate()

  const submit = async (e) => {
    e.preventDefault(); setErr(''); setLoading(true)
    try {
      const r = await api.post('/auth/login', { username: u, password: p })
      localStorage.setItem('token', r.data.token)
      localStorage.setItem('nama', r.data.nama)
      nav('/dashboard')
    } catch (ex) { setErr(errMsg(ex)) } finally { setLoading(false) }
  }

  return (
    <div className="login">
      <div className="login-brand">
        <div className="brand">
          <div className="brand-mark"><Icon name="home" size={20} /></div>
          <div><div className="brand-name">KosKita</div><div className="brand-sub">Manajemen Kos</div></div>
        </div>
        <h1 className="display">Kelola kos lebih <em>rapi</em>, lebih <em>otomatis</em>.</h1>
        <p className="login-tagline">Satu dasbor untuk kamar, penghuni, tagihan, meteran, dan pemasukan.</p>
        <div className="feats">
          {FITUR.map((f, i) => (
            <div className="feat" key={i} style={{ animationDelay: `${0.15 + i * 0.08}s` }}>
              <div className="fi"><Icon name={f.icon} /></div>{f.teks}
            </div>
          ))}
        </div>
        <div className="login-copy">© 2026 KosKita · Sistem Manajemen Kos & Apartemen</div>
      </div>

      <div className="login-form">
        <form className="login-box fade-up" onSubmit={submit}>
          <h2>Masuk ke Dasbor</h2>
          <p className="muted">Gunakan akun pemilik kos Anda.</p>
          <label className="field"><span>Username</span>
            <input value={u} onChange={(e) => setU(e.target.value)} placeholder="pemilik" autoFocus required />
          </label>
          <label className="field"><span>Password</span>
            <input type="password" value={p} onChange={(e) => setP(e.target.value)} placeholder="••••••" required />
          </label>
          {err && <div className="form-error">{err}</div>}
          <button className="btn primary full" disabled={loading}>{loading ? 'Memproses…' : 'Masuk'}</button>
          <div className="demo-hint">Akun demo — username: <b>pemilik</b> · password: <b>kos123</b></div>
        </form>
      </div>
    </div>
  )
}