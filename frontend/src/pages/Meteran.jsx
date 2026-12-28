import React, { useEffect, useState } from 'react'
import { api, errMsg } from '../api'
import { Badge, Empty, Icon, Loading, useToast } from '../components/ui'
import { periodeIni, rupiah } from '../utils'

// Cermin tarif resmi PLN (blok progresif) & zona PDAM — sama persis dengan backend
const TARIF_PLN = {
  'R1M-450': [[20, 415], [40, 605], [Infinity, 1114]],
  'R1-900S': [[20, 605], [40, 605], [Infinity, 1352]],
  'R1-900': [[Infinity, 1352]],
  'R1-1300': [[Infinity, 1444]],
  'R2-3500': [[Infinity, 1699]],
  'R3-5500': [[Infinity, 1699]],
}
const LABEL_PLN = {
  'R1M-450': 'R1M 450VA Subsidi', 'R1-900S': 'R1 900VA Subsidi', 'R1-900': 'R1 900VA Non-Subsidi',
  'R1-1300': 'R1 1300VA', 'R2-3500': 'R2 3500VA', 'R3-5500': 'R3 5500VA+',
}
const TARIF_AIR = { rumah: 6500, komersial: 12500, industri: 18000 }
const LABEL_AIR = { rumah: 'Rumah Tangga', komersial: 'Komersial', industri: 'Industri' }

const hitungListrik = (gol, kwh) => {
  const blok = TARIF_PLN[gol] || TARIF_PLN['R1-1300']
  let sisa = kwh, total = 0, prev = 0
  for (const [limit, harga] of blok) {
    if (sisa <= 0) break
    const ambil = limit === Infinity ? sisa : Math.min(limit - prev, sisa)
    total += ambil * harga; sisa -= ambil; prev = limit
  }
  return Math.round(total)
}
const hitungAir = (zona, m3) => Math.round(m3 * (TARIF_AIR[zona] || 8000))

function Panel({ jenis, info, data, draft, onChange, onSave, saving }) {
  const isL = jenis === 'listrik'
  const gol = isL ? (info.golongan_listrik || 'R1-1300') : (info.zona_air || 'komersial')
  const awal = parseFloat(draft.angka_awal)
  const akhir = parseFloat(draft.angka_akhir)
  const valid = !isNaN(awal) && !isNaN(akhir) && awal >= 0 && akhir >= awal
  const pakai = valid ? akhir - awal : 0
  const biaya = valid ? (isL ? hitungListrik(gol, pakai) : hitungAir(gol, pakai)) : 0
  const satuan = isL ? 'kWh' : 'm³'

  return (
    <div className={`meter-panel ${jenis}`}>
      <div className="meter-head">
        <span className="meter-label"><Icon name={isL ? 'zap' : 'droplet'} size={15} /> {isL ? 'Listrik' : 'Air'}</span>
        <span className="meter-gol">{isL ? `PLN · ${LABEL_PLN[gol] || gol}` : `PDAM · ${LABEL_AIR[gol] || gol}`}</span>
      </div>
      <div className="meter-inputs">
        <label><span>Meter Awal</span>
          <input type="number" placeholder="cth: 1240" value={draft.angka_awal} onChange={(e) => onChange('angka_awal', e.target.value)} />
        </label>
        <label><span>Meter Akhir</span>
          <input type="number" placeholder="cth: 1372" value={draft.angka_akhir} onChange={(e) => onChange('angka_akhir', e.target.value)} />
        </label>
      </div>
      <div className="meter-foot">
        <span className="muted small">
          {valid ? <>Pemakaian <b>{pakai} {satuan}</b> · Biaya <b>{rupiah(biaya)}</b></> : 'Isi meter awal & akhir'}
        </span>
        <button className="btn sm primary" disabled={!valid || saving} onClick={onSave}>
          {saving ? '…' : data ? 'Perbarui' : 'Simpan'}
        </button>
      </div>
      {data && <div className="meter-saved small muted">Tersimpan: {data.pemakaian} {satuan} · {rupiah(data.total)}</div>}
    </div>
  )
}

export default function Meteran() {
  const [periode, setPeriode] = useState(periodeIni())
  const [items, setItems] = useState(null)
  const [error, setError] = useState('')
  const [drafts, setDrafts] = useState({})
  const [saving, setSaving] = useState('')
  const toast = useToast()

  const load = () => {
    setError('')
    api.get(`/meteran?periode=${periode}`)
      .then((r) => {
        const list = r.data.items || []
        setItems(list)
        const d = {}
        list.forEach((it) => {
          d[it.kamar_id] = {
            listrik: { angka_awal: it.listrik ? String(it.listrik.angka_awal) : '', angka_akhir: it.listrik ? String(it.listrik.angka_akhir) : '' },
            air: { angka_awal: it.air ? String(it.air.angka_awal) : '', angka_akhir: it.air ? String(it.air.angka_akhir) : '' },
          }
        })
        setDrafts(d)
      })
      .catch((e) => { setError(errMsg(e)); setItems([]) })
  }
  useEffect(() => { setItems(null); load() }, [periode]) // eslint-disable-line

  const ubah = (kid, jenis, k, v) =>
    setDrafts((d) => ({ ...d, [kid]: { ...d[kid], [jenis]: { ...d[kid][jenis], [k]: v } } }))

  const simpan = async (kid, jenis) => {
    setSaving(kid + jenis)
    try {
      const draf = drafts[kid][jenis]
      const r = await api.post('/meteran', {
        kamar_id: kid, jenis, periode,
        angka_awal: parseFloat(draf.angka_awal) || 0,
        angka_akhir: parseFloat(draf.angka_akhir),
      })
      toast('success', `Meteran ${jenis} tersimpan · biaya ${rupiah(r.data.total)} — tagihan disesuaikan otomatis`)
      load()
    } catch (ex) { toast('error', errMsg(ex)) } finally { setSaving('') }
  }

  if (error) return (
    <div className="page">
      <div className="card">
        <Empty icon="zap" title="Gagal memuat data meteran" desc={error} />
        <div style={{ textAlign: 'center' }}><button className="btn primary" onClick={load}>Coba Lagi</button></div>
      </div>
    </div>
  )
  if (!items) return <Loading />

  return (
    <div className="page">
      <div className="page-head fade-up">
        <div>
          <h1 className="display">Listrik & Air</h1>
          <p className="muted">Biaya dihitung otomatis sesuai golongan PLN & zona PDAM tiap kamar.</p>
        </div>
        <input type="month" className="input-month" value={periode} onChange={(e) => setPeriode(e.target.value)} />
      </div>

      {items.length === 0 ? (
        <div className="card"><Empty icon="grid" title="Tidak ada kamar aktif" desc="Tambahkan kamar terlebih dahulu di menu Kamar." /></div>
      ) : (
        <div className="meter-grid">
          {items.map((it, i) => drafts[it.kamar_id] && (
            <div className="card meter-card fade-up" key={it.kamar_id} style={{ animationDelay: `${Math.min(i * 0.05, 0.3)}s` }}>
              <div className="meter-title">
                <div><b className="big">{it.nomor}</b> <span className="muted">{it.nama}</span></div>
                <span className="muted small">{it.penghuni?.length ? it.penghuni.join(', ') : 'Kosong'}</span>
              </div>
              <Panel jenis="listrik" info={it} data={it.listrik} draft={drafts[it.kamar_id].listrik}
                onChange={(k, v) => ubah(it.kamar_id, 'listrik', k, v)}
                onSave={() => simpan(it.kamar_id, 'listrik')} saving={saving === it.kamar_id + 'listrik'} />
              <Panel jenis="air" info={it} data={it.air} draft={drafts[it.kamar_id].air}
                onChange={(k, v) => ubah(it.kamar_id, 'air', k, v)}
                onSave={() => simpan(it.kamar_id, 'air')} saving={saving === it.kamar_id + 'air'} />
            </div>
          ))}
        </div>
      )}
    </div>
  )
}