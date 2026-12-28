import React, { useEffect, useState } from 'react'
import { api, errMsg } from '../api'
import { Badge, Empty, Icon, Loading, useToast } from '../components/ui'
import { periodeLabel, rupiah, selisihHari, tgl, waLink } from '../utils'

export default function Pengingat() {
  const [data, setData] = useState(null)
  const toast = useToast()
  const load = () => api.get('/pengingat').then((r) => setData(r.data))
  useEffect(() => { load() }, [])
  if (!data) return <Loading />

  const telat = data.items.filter((i) => i.kategori === 'terlambat')
  const segera = data.items.filter((i) => i.kategori === 'segera')

  const lunas = async (t) => {
    try { await api.put(`/tagihan/${t.id}/bayar`, { metode: 'Tunai' }); toast('success', `${t.nama} ditandai lunas`); load() }
    catch (ex) { toast('error', errMsg(ex)) }
  }

  const Card = ({ t }) => {
    const hari = selisihHari(t.jatuh_tempo, data.today)
    const isTelat = t.kategori === 'terlambat'
    return (
      <div className={`rem-card ${isTelat ? 'late' : ''} fade-up`}>
        <div className={`rem-days ${isTelat ? 'red' : 'amber'}`}>
          <b>{Math.abs(hari)}</b><span>{isTelat ? 'hari lewat' : 'hari lagi'}</span>
        </div>
        <div className="rem-main">
          <b>{t.nama} <span className="muted">· Kamar {t.kamar_nomor}</span></b>
          <div className="muted small">{periodeLabel(t.periode)} · jatuh tempo {tgl(t.jatuh_tempo)}</div>
          <div className="rem-total">{rupiah(t.total)}</div>
        </div>
        <div className="rem-actions">
          <a className="btn sm wa" href={waLink(t, data.nama_kos)} target="_blank" rel="noreferrer"><Icon name="wa" size={14} /> Kirim WA</a>
          <button className="btn sm ghost" onClick={() => lunas(t)}><Icon name="check" size={14} /> Lunas</button>
        </div>
      </div>
    )
  }

  return (
    <div className="page">
      <div className="page-head fade-up">
        <div>
          <h1 className="display">Pengingat Pembayaran</h1>
          <p className="muted">Tagihan yang jatuh tempo dalam 7 hari atau sudah lewat. Kirim pengingat langsung via WhatsApp.</p>
        </div>
      </div>

      {data.items.length === 0 ? (
        <div className="card fade-up"><Empty icon="bell" title="Semua aman! 🎉" desc="Tidak ada tagihan yang perlu diingatkan saat ini." /></div>
      ) : (
        <>
          {telat.length > 0 && <>
            <h3 className="section-title red fade-up"><Icon name="clock" size={16} /> Terlambat ({telat.length})</h3>
            <div className="rem-list">{telat.map((t) => <Card key={t.id} t={t} />)}</div>
          </>}
          {segera.length > 0 && <>
            <h3 className="section-title fade-up"><Icon name="bell" size={16} /> Segera Jatuh Tempo ({segera.length})</h3>
            <div className="rem-list">{segera.map((t) => <Card key={t.id} t={t} />)}</div>
          </>}
        </>
      )}
    </div>
  )
}