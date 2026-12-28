import React, { useEffect, useState } from 'react'
import { api, errMsg } from '../api'
import { Badge, Empty, Icon, Loading, Modal, useConfirm, useToast } from '../components/ui'
import { hariIni, periodeIni, periodeLabel, rupiah, statusTagihan, tgl } from '../utils'

export default function Tagihan() {
  const [periode, setPeriode] = useState(periodeIni())
  const [items, setItems] = useState(null)
  const [filter, setFilter] = useState('semua')
  const [q, setQ] = useState('')
  const [bayar, setBayar] = useState(null)
  const [metode, setMetode] = useState('Tunai')
  const [jumlahBayar, setJumlahBayar] = useState('')   // STRING, bukan angka → bebas ketik
  const toast = useToast()
  const confirm = useConfirm()

  const load = () => api.get(`/tagihan?periode=${periode}`).then((r) => setItems(r.data.items)).catch(() => setItems([]))
  useEffect(() => { load() }, [periode])

  const generate = async () => {
    try {
      const r = await api.post('/tagihan/generate', { periode })
      toast('success', r.data.dibuat > 0 ? `${r.data.dibuat} tagihan baru dibuat untuk ${periodeLabel(periode)}` : 'Semua tagihan periode ini sudah ada')
      load()
    } catch (ex) { toast('error', errMsg(ex)) }
  }

  // Buka modal: jumlah langsung terisi SISA tagihan (bukan 0)
  const openBayar = (t) => {
    setBayar(t)
    setMetode('Tunai')
    setJumlahBayar(String(t.total - (t.dibayar_sebagian || 0)))
  }

  const sisa = bayar ? bayar.total - (bayar.dibayar_sebagian || 0) : 0
  const jumlahInput = parseInt(jumlahBayar, 10) || 0
  const isFull = jumlahInput >= sisa

  const prosesBayar = async () => {
    const jumlah = Math.min(Math.max(jumlahInput, 1), sisa)
    try {
      const r = await api.put(`/tagihan/${bayar.id}/bayar`, { metode, jumlah })
      toast('success', r.data.status === 'lunas'
        ? `Pembayaran ${bayar.nama} lunas 🎉`
        : `Cicilan ${bayar.nama} tercatat · sisa ${rupiah(r.data.sisa)}`)
      setBayar(null)
      load()
    } catch (ex) { toast('error', errMsg(ex)) }
  }

  const batal = async (t) => {
    if (await confirm({ title: 'Batalkan status lunas?', desc: `Tagihan ${t.nama} periode ${periodeLabel(t.periode)} akan kembali menjadi belum bayar.`, ok: 'Batalkan Lunas', danger: true })) {
      try { await api.put(`/tagihan/${t.id}/batal`); toast('success', 'Status dikembalikan'); load() }
      catch (ex) { toast('error', errMsg(ex)) }
    }
  }

  if (!items) return <Loading />

  const lunas = items.filter((t) => t.status === 'lunas')
  const belum = items.filter((t) => t.status !== 'lunas')
  const telat = belum.filter((t) => t.status !== 'nyicil' && t.jatuh_tempo < hariIni())
  const sum = (a) => a.reduce((x, y) => x + y.total, 0)

  const shown = items.filter((t) => {
    const st = statusTagihan(t)
    const cocok =
      filter === 'semua' ||
      (filter === 'lunas' && st.label === 'Lunas') ||
      (filter === 'belum' && (st.label === 'Belum Bayar' || st.label === 'Nyicil')) ||
      (filter === 'terlambat' && st.label === 'Terlambat')
    return cocok && t.nama.toLowerCase().includes(q.toLowerCase())
  })

  return (
    <div className="page">
      <div className="page-head fade-up">
        <div>
          <h1 className="display">Tagihan</h1>
          <p className="muted">Tagihan bulanan otomatis: sewa + listrik + air. Mendukung pembayaran cicilan.</p>
        </div>
        <div className="head-actions">
          <input type="month" className="input-month" value={periode} onChange={(e) => { setPeriode(e.target.value); setItems(null) }} />
          <button className="btn primary" onClick={generate}><Icon name="zap" size={16} /> Generate Tagihan</button>
        </div>
      </div>

      <div className="mini-stats fade-up">
        <div className="mini"><span className="muted small">Total Tagihan</span><b>{rupiah(sum(items))}</b></div>
        <div className="mini ok"><span className="muted small">Sudah Lunas ({lunas.length})</span><b>{rupiah(sum(lunas))}</b></div>
        <div className="mini warn"><span className="muted small">Belum/Nyicil ({belum.length})</span><b>{rupiah(sum(belum))}</b></div>
        <div className="mini bad"><span className="muted small">Terlambat ({telat.length})</span><b>{rupiah(sum(telat))}</b></div>
      </div>

      <div className="toolbar fade-up">
        <div className="chips">
          {[['semua', 'Semua'], ['belum', 'Belum Bayar'], ['terlambat', 'Terlambat'], ['lunas', 'Lunas']].map(([v, l]) => (
            <button key={v} className={`chip ${filter === v ? 'active' : ''}`} onClick={() => setFilter(v)}>{l}</button>
          ))}
        </div>
        <div className="search-box"><Icon name="search" size={16} />
          <input placeholder="Cari nama penghuni…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>

      <div className="card table-card fade-up">
        {shown.length === 0 ? <Empty icon="receipt" title="Tidak ada tagihan" desc="Klik 'Generate Tagihan' untuk membuat tagihan periode ini." /> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Penghuni</th><th>Kamar</th><th>Sewa</th><th>Listrik</th><th>Air</th><th>Total</th><th>Jatuh Tempo</th><th>Status</th><th></th></tr></thead>
              <tbody>
                {shown.map((t) => {
                  const st = statusTagihan(t)
                  return (
                    <tr key={t.id}>
                      <td>
                        <div className="cell-user">
                          <div className="avatar">{t.nama[0]}</div>
                          <div>
                            <b>{t.nama}</b>
                            <div className="muted small">
                              {t.status === 'lunas'
                                ? `${t.metode} · ${tgl(t.dibayar_pada)}`
                                : t.status === 'nyicil'
                                  ? `Terbayar ${rupiah(t.dibayar_sebagian || 0)} · sisa ${rupiah(t.total - (t.dibayar_sebagian || 0))}`
                                  : (t.telepon || '—')}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td><Badge tone="blue">{t.kamar_nomor}</Badge></td>
                      <td>{rupiah(t.biaya_sewa)}</td>
                      <td>{rupiah(t.biaya_listrik)}</td>
                      <td>{rupiah(t.biaya_air)}</td>
                      <td><b>{rupiah(t.total)}</b></td>
                      <td>{tgl(t.jatuh_tempo)}</td>
                      <td><Badge tone={st.tone}>{st.label}</Badge></td>
                      <td>
                        {t.status !== 'lunas'
                          ? <button className="btn sm primary" onClick={() => openBayar(t)}><Icon name="check" size={14} /> Bayar</button>
                          : <button className="btn sm ghost" onClick={() => batal(t)}>Batalkan</button>}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal open={!!bayar} onClose={() => setBayar(null)} title="Catat Pembayaran">
        {bayar && <>
          <div className="pay-summary">
            <div>
              <b>{bayar.nama}</b> · Kamar {bayar.kamar_nomor}
              <div className="muted small">{periodeLabel(bayar.periode)}</div>
              {(bayar.dibayar_sebagian || 0) > 0 && (
                <div className="muted small">Sudah dibayar: <b>{rupiah(bayar.dibayar_sebagian)}</b></div>
              )}
            </div>
            <div className="pay-total">{rupiah(bayar.total)}</div>
          </div>

          <label className="field">
            <span>Jumlah Bayar · sisa tagihan {rupiah(sisa)}</span>
            <input type="number" min="1" max={sisa} value={jumlahBayar}
              onChange={(e) => setJumlahBayar(e.target.value)}
              onFocus={(e) => e.target.select()} />
          </label>
          <div className="quick-amt">
            <button type="button" className="chip" onClick={() => setJumlahBayar(String(sisa))}>Uang Pas</button>
            <button type="button" className="chip" onClick={() => setJumlahBayar(String(Math.round(sisa / 2)))}>Setengah</button>
          </div>

          <div className="metode-grid">
            {['Tunai', 'Transfer', 'QRIS'].map((m) => (
              <button key={m} type="button" className={`metode ${metode === m ? 'active' : ''}`} onClick={() => setMetode(m)}>
                <Icon name={m === 'Tunai' ? 'wallet' : 'receipt'} size={18} />{m}
              </button>
            ))}
          </div>

          <div className="modal-actions">
            <button className="btn ghost" onClick={() => setBayar(null)}>Batal</button>
            <button className="btn primary" onClick={prosesBayar}>
              <Icon name="check" size={16} /> {isFull ? 'Tandai Lunas' : 'Catat Cicilan'}
            </button>
          </div>
        </>}
      </Modal>
    </div>
  )
}