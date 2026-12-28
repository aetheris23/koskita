import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { api } from '../api'
import { Icon, Loading, Badge } from '../components/ui'
import { rupiah, salam, tgl, periodeLabel, statusTagihan } from '../utils'

export default function Dashboard() {
  const [d, setD] = useState(null)
  useEffect(() => { api.get('/dashboard').then((r) => setD(r.data)) }, [])
  if (!d) return <Loading />

  const nama = (localStorage.getItem('nama') || 'Pemilik').split(' ')[0]
  const C = 2 * Math.PI * 42

  return (
    <div className="page">
      <div className="page-head fade-up">
        <div>
          <h1 className="display">{salam()}, {nama} 👋</h1>
          <p className="muted">{d.nama_kos} — ringkasan kos Anda hari ini.</p>
        </div>
        <div className="head-actions">
          <Link to="/meteran" className="btn ghost"><Icon name="zap" size={16} /> Catat Meteran</Link>
          <Link to="/tagihan" className="btn primary"><Icon name="receipt" size={16} /> Kelola Tagihan</Link>
        </div>
      </div>

      <div className="stats">
        <div className="stat-card tone-green fade-up">
          <div className="stat-icon"><Icon name="wallet" size={20} /></div>
          <div className="stat-value">{rupiah(d.pemasukan_bulan_ini)}</div>
          <div className="stat-label">Pemasukan Bulan Ini</div>
          <div className="stat-sub">{d.lunas_bulan_ini} tagihan lunas</div>
        </div>
        <div className="stat-card tone-amber fade-up" style={{ animationDelay: '.06s' }}>
          <div className="stat-icon"><Icon name="grid" size={20} /></div>
          <div className="stat-value">{d.okupansi}%</div>
          <div className="stat-label">Okupansi Kamar</div>
          <div className="stat-sub">{d.kamar_terisi} dari {d.total_kamar} kamar terisi</div>
        </div>
        <div className="stat-card tone-blue fade-up" style={{ animationDelay: '.12s' }}>
          <div className="stat-icon"><Icon name="users" size={20} /></div>
          <div className="stat-value">{d.penghuni_aktif}</div>
          <div className="stat-label">Penghuni Aktif</div>
          <div className="stat-sub">{d.kamar_tersedia} kamar masih tersedia</div>
        </div>
        <div className="stat-card tone-red fade-up" style={{ animationDelay: '.18s' }}>
          <div className="stat-icon"><Icon name="receipt" size={20} /></div>
          <div className="stat-value">{rupiah(d.piutang)}</div>
          <div className="stat-label">Belum Dibayar</div>
          <div className="stat-sub">{d.tagihan_belum} tagihan · {d.tagihan_terlambat} terlambat</div>
        </div>
      </div>

      <div className="grid-2">
        <div className="card fade-up">
          <div className="card-head"><h3>Pemasukan 6 Bulan Terakhir</h3></div>
          <ResponsiveContainer width="100%" height={250}>
            <AreaChart data={d.grafik} margin={{ top: 10, left: 0, right: 10 }}>
              <defs>
                <linearGradient id="g1" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#14614E" stopOpacity={0.25} />
                  <stop offset="100%" stopColor="#14614E" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke="#E7EBE6" />
              <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={12} />
              <YAxis tickFormatter={(v) => (v / 1e6) + 'jt'} tickLine={false} axisLine={false} fontSize={12} width={44} />
              <Tooltip formatter={(v) => [rupiah(v), 'Pemasukan']} />
              <Area dataKey="total" stroke="#14614E" strokeWidth={2.5} fill="url(#g1)" />
            </AreaChart>
          </ResponsiveContainer>
        </div>

        <div className="card fade-up donut-card">
          <div className="card-head"><h3>Tingkat Hunian</h3></div>
          <div className="donut-wrap">
            <svg viewBox="0 0 100 100" className="donut">
              <circle cx="50" cy="50" r="42" className="donut-bg" />
              <circle cx="50" cy="50" r="42" className="donut-fg"
                strokeDasharray={`${(C * d.okupansi) / 100} ${C}`} transform="rotate(-90 50 50)" />
              <text x="50" y="48" className="donut-num">{d.okupansi}%</text>
              <text x="50" y="61" className="donut-sub">terisi</text>
            </svg>
            <div className="donut-legend">
              <div><span className="lg-dot" style={{ background: '#14614E' }} /> {d.kamar_terisi} kamar terisi</div>
              <div><span className="lg-dot" style={{ background: '#F2A33C' }} /> {d.kamar_tersedia} tersedia</div>
              <div><span className="lg-dot" style={{ background: '#C9D2CB' }} /> {d.perawatan} perawatan</div>
              <div className="muted small">Kapasitas total: {d.kapasitas} orang</div>
            </div>
          </div>
        </div>
      </div>

      <div className="grid-2">
        <div className="card fade-up">
          <div className="card-head"><h3>Pembayaran Terakhir</h3><Link to="/tagihan" className="link">Semua →</Link></div>
          {d.recent.length === 0 ? <p className="muted small">Belum ada pembayaran.</p> : d.recent.map((r) => (
            <div className="row-list" key={r.id}>
              <div className="avatar">{r.nama[0]}</div>
              <div className="row-main">
                <b>{r.nama}</b>
                <span className="muted small">Kamar {r.kamar_nomor} · {periodeLabel(r.periode)} · {tgl(r.dibayar_pada)}</span>
              </div>
              <div className="row-right"><b>{rupiah(r.total)}</b><Badge tone="green">{r.metode}</Badge></div>
            </div>
          ))}
        </div>

        <div className="card fade-up">
          <div className="card-head"><h3>Pengingat Terdekat</h3><Link to="/pengingat" className="link">Semua →</Link></div>
          {d.pengingat.length === 0 ? <p className="muted small">Tidak ada tagihan mendesak. Mantap! 🎉</p> : d.pengingat.map((t) => {
            const st = statusTagihan({ ...t, status: 'belum' })
            return (
              <div className="row-list" key={t.id}>
                <div className={`avatar ${st.tone === 'red' ? 'red' : 'amber'}`}><Icon name="clock" size={16} /></div>
                <div className="row-main">
                  <b>{t.nama}</b>
                  <span className="muted small">Kamar {t.kamar_nomor} · jatuh tempo {tgl(t.jatuh_tempo)}</span>
                </div>
                <div className="row-right"><b>{rupiah(t.total)}</b><Badge tone={st.tone}>{st.label}</Badge></div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}