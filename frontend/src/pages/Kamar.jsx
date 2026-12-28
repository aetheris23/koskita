import React, { useEffect, useState } from 'react'
import { api, errMsg } from '../api'
import { Badge, Empty, Field, Icon, Loading, Modal, useConfirm, useToast } from '../components/ui'
import { rupiah, rekomendasiHarga } from '../utils'

const FORM = {
  nomor: '', nama: '', lantai: 1, kapasitas: 1, harga_sewa: '', fasilitas: '',
  status: 'aktif', catatan: '', golongan_listrik: 'R1-1300', zona_air: 'komersial',
}
const STATUS = {
  tersedia: { t: 'Tersedia', tone: 'green', c: '#2E9B77' },
  penuh: { t: 'Penuh', tone: 'amber', c: '#E09A35' },
  perawatan: { t: 'Perawatan', tone: 'gray', c: '#9AA69D' },
}
const PILIHAN_PLN = [
  { kode: 'R1M-450', label: 'R1M / 450 VA (Subsidi)' },
  { kode: 'R1-900S', label: 'R1 / 900 VA (Subsidi)' },
  { kode: 'R1-900', label: 'R1 / 900 VA (Non-Subsidi)' },
  { kode: 'R1-1300', label: 'R1 / 1300 VA (Standar Kos)' },
  { kode: 'R2-3500', label: 'R2 / 3500 VA' },
  { kode: 'R3-5500', label: 'R3 / 5500 VA+' },
]
const PILIHAN_AIR = [
  { kode: 'rumah', label: 'PDAM Rumah Tangga' },
  { kode: 'komersial', label: 'PDAM Komersial / Bisnis' },
  { kode: 'industri', label: 'PDAM Industri' },
]

export default function Kamar() {
  // ⚠️ SEMUA hooks wajib di atas, sebelum return bersyarat apa pun
  const [items, setItems] = useState(null)
  const [filter, setFilter] = useState('semua')
  const [q, setQ] = useState('')
  const [modal, setModal] = useState(false)
  const [edit, setEdit] = useState(null)
  const [form, setForm] = useState(FORM)
  const toast = useToast()
  const confirm = useConfirm()

  const load = () => api.get('/kamar').then((r) => setItems(r.data.items)).catch(() => setItems([]))
  useEffect(() => { load() }, [])

  // Rekomendasi harga: fungsi murni (bukan hook) → aman dipanggil di mana saja
  const rekom = rekomendasiHarga(form.nomor, form.lantai, form.kapasitas, form.fasilitas)

  const openAdd = () => { setEdit(null); setForm(FORM); setModal(true) }
  const openEdit = (k) => { setEdit(k); setForm({ ...FORM, ...k }); setModal(true) }
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))

  const save = async (e) => {
    e.preventDefault()
    try {
      if (edit) await api.put(`/kamar/${edit.id}`, form)
      else await api.post('/kamar', form)
      toast('success', edit ? 'Kamar diperbarui' : 'Kamar ditambahkan')
      setModal(false); load()
    } catch (ex) { toast('error', errMsg(ex)) }
  }

  const del = async (k) => {
    if (await confirm({ title: 'Hapus kamar?', desc: `Kamar ${k.nomor} (${k.nama}) akan dihapus permanen.`, ok: 'Hapus', danger: true })) {
      try { await api.delete(`/kamar/${k.id}`); toast('success', 'Kamar dihapus'); load() }
      catch (ex) { toast('error', errMsg(ex)) }
    }
  }

  if (!items) return <Loading />

  const shown = items.filter((k) =>
    (filter === 'semua' || k.status_okupansi === filter) &&
    (k.nomor + k.nama + (k.penghuni || []).join(' ')).toLowerCase().includes(q.toLowerCase())
  )

  return (
    <div className="page">
      <div className="page-head fade-up">
        <div>
          <h1 className="display">Kamar</h1>
          <p className="muted">{items.length} kamar · {items.filter((k) => k.status_okupansi === 'tersedia').length} tersedia</p>
        </div>
        <button className="btn primary" onClick={openAdd}><Icon name="plus" size={16} /> Tambah Kamar</button>
      </div>

      <div className="toolbar fade-up">
        <div className="chips">
          {['semua', 'tersedia', 'penuh', 'perawatan'].map((f) => (
            <button key={f} className={`chip ${filter === f ? 'active' : ''}`} onClick={() => setFilter(f)}>
              {f[0].toUpperCase() + f.slice(1)}
            </button>
          ))}
        </div>
        <div className="search-box"><Icon name="search" size={16} />
          <input placeholder="Cari nomor, nama kamar, atau penghuni…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>

      {shown.length === 0 ? <Empty title="Tidak ada kamar cocok" desc="Ubah filter atau tambahkan kamar baru." /> : (
        <div className="rooms">
          {shown.map((k, i) => {
            const s = STATUS[k.status_okupansi] || STATUS.tersedia
            const gol = PILIHAN_PLN.find((p) => p.kode === k.golongan_listrik)
            const zona = PILIHAN_AIR.find((p) => p.kode === k.zona_air)
            return (
              <div className="room-card fade-up" key={k.id} style={{ '--rc': s.c, animationDelay: `${Math.min(i * 0.04, 0.3)}s` }}>
                <div className="room-top">
                  <div>
                    <div className="room-nomor">{k.nomor}</div>
                    <div className="room-nama">{k.nama || '—'}</div>
                  </div>
                  <Badge tone={s.tone}>{s.t}</Badge>
                </div>
                <div className="room-meta">Lantai {k.lantai} · Kapasitas {k.kapasitas} · Terisi {k.terisi}</div>
                <div className="room-price">{rupiah(k.harga_sewa)}<span className="muted"> /bulan</span></div>
                <div className="room-meta small">
                  ⚡ {gol ? gol.label : (k.golongan_listrik || 'R1 1300VA')} · 💧 {zona ? zona.label : (k.zona_air || 'komersial')}
                </div>
                {k.fasilitas && <div className="room-fas">{k.fasilitas.split(',').filter(Boolean).map((f, j) => <span key={j}>{f.trim()}</span>)}</div>}
                <div className="room-penghuni">
                  {(k.penghuni || []).length
                    ? <>{k.penghuni.map((p, j) => <span key={j} className="avatar sm">{p[0]}</span>)}<span className="small muted">{k.penghuni.join(', ')}</span></>
                    : <span className="muted small">Kosong</span>}
                </div>
                <div className="room-foot">
                  <span className="small muted">{(k.penghuni || []).length}/{k.kapasitas} terisi</span>
                  <div className="room-actions">
                    <button className="btn sm ghost" onClick={() => openEdit(k)}><Icon name="edit" size={14} /> Edit</button>
                    <button className="btn sm ghost danger-ghost" onClick={() => del(k)}><Icon name="trash" size={14} /> Hapus</button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      <Modal open={modal} onClose={() => setModal(false)} title={edit ? `Edit Kamar ${edit.nomor}` : 'Tambah Kamar'} wide>
        <form onSubmit={save}>
          <div className="form-grid">
            <Field label="Nomor Kamar *"><input required value={form.nomor} onChange={(e) => set('nomor', e.target.value)} placeholder="A1 / B2 / C3…" /></Field>
            <Field label="Nama Kamar"><input value={form.nama} onChange={(e) => set('nama', e.target.value)} placeholder="Anggrek" /></Field>
            <Field label="Lantai"><input type="number" min="1" value={form.lantai} onChange={(e) => set('lantai', +e.target.value)} /></Field>
            <Field label="Kapasitas (orang)"><input type="number" min="1" value={form.kapasitas} onChange={(e) => set('kapasitas', +e.target.value)} /></Field>
            <Field label="Harga Sewa / Bulan *">
              <input type="number" required min="0" value={form.harga_sewa} onChange={(e) => set('harga_sewa', +e.target.value)} />
              {rekom && (
                <div className="rekom-box">
                  <span>💡 Nomor <b>{form.nomor.toUpperCase()}</b> ≈ kategori <b>{rekom.kategori}</b> · saran {rupiah(rekom.harga)}/bln</span>
                  <button type="button" className="btn sm ghost" onClick={() => set('harga_sewa', rekom.harga)}>Pakai</button>
                </div>
              )}
            </Field>
            <Field label="Status Kamar">
              <select value={form.status} onChange={(e) => set('status', e.target.value)}>
                <option value="aktif">Aktif</option><option value="perawatan">Perawatan</option>
              </select>
            </Field>
            <Field label="Golongan Listrik (tarif PLN otomatis)">
              <select value={form.golongan_listrik} onChange={(e) => set('golongan_listrik', e.target.value)}>
                {PILIHAN_PLN.map((p) => <option key={p.kode} value={p.kode}>{p.label}</option>)}
              </select>
            </Field>
            <Field label="Zona Air (tarif PDAM otomatis)">
              <select value={form.zona_air} onChange={(e) => set('zona_air', e.target.value)}>
                {PILIHAN_AIR.map((p) => <option key={p.kode} value={p.kode}>{p.label}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Fasilitas (pisahkan dengan koma)"><input value={form.fasilitas} onChange={(e) => set('fasilitas', e.target.value)} placeholder="AC, Kasur, KM Dalam, Balkon" /></Field>
          <Field label="Catatan"><textarea rows="2" value={form.catatan} onChange={(e) => set('catatan', e.target.value)} /></Field>
          <div className="modal-actions">
            <button type="button" className="btn ghost" onClick={() => setModal(false)}>Batal</button>
            <button className="btn primary">{edit ? 'Simpan Perubahan' : 'Tambah Kamar'}</button>
          </div>
        </form>
      </Modal>
    </div>
  )
}