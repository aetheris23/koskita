import React, { useEffect, useState } from 'react'
import { api, errMsg } from '../api'
import { Badge, Empty, Field, Icon, Loading, Modal, useConfirm, useToast } from '../components/ui'
import { hariIni, tgl } from '../utils'

const FORM = { kamar_id: '', nama: '', telepon: '', pekerjaan: '', tanggal_masuk: hariIni() }

export default function Penghuni() {
  const [items, setItems] = useState(null)
  const [kamars, setKamars] = useState([])
  const [tab, setTab] = useState('aktif')
  const [q, setQ] = useState('')
  const [modal, setModal] = useState(false)
  const [edit, setEdit] = useState(null)
  const [form, setForm] = useState(FORM)
  const [keluar, setKeluar] = useState(null)
  const [tglKeluar, setTglKeluar] = useState(hariIni())
  const toast = useToast(); const confirm = useConfirm()

  const load = () => {
    api.get('/penghuni').then((r) => setItems(r.data.items))
    api.get('/kamar').then((r) => setKamars(r.data.items))
  }
  useEffect(() => { load() }, [])
  if (!items) return <Loading />

  const openAdd = () => { setEdit(null); setForm(FORM); setModal(true) }
  const openEdit = (p) => { setEdit(p); setForm({ kamar_id: p.kamar_id, nama: p.nama, telepon: p.telepon, pekerjaan: p.pekerjaan, tanggal_masuk: p.tanggal_masuk }); setModal(true) }
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))

  const save = async (e) => {
    e.preventDefault()
    try {
      if (edit) await api.put(`/penghuni/${edit.id}`, { ...form, kamar_id: +form.kamar_id })
      else await api.post('/penghuni', { ...form, kamar_id: +form.kamar_id })
      toast('success', edit ? 'Data penghuni diperbarui' : 'Penghuni ditambahkan')
      setModal(false); load()
    } catch (ex) { toast('error', errMsg(ex)) }
  }

  const prosesKeluar = async () => {
    try {
      await api.post(`/penghuni/${keluar.id}/keluar`, { tanggal_keluar: tglKeluar })
      toast('success', `${keluar.nama} telah check-out`)
      setKeluar(null); load()
    } catch (ex) { toast('error', errMsg(ex)) }
  }

  const del = async (p) => {
    if (await confirm({ title: 'Hapus penghuni?', desc: `Semua data & tagihan ${p.nama} akan dihapus permanen.`, ok: 'Hapus', danger: true })) {
      try { await api.delete(`/penghuni/${p.id}`); toast('success', 'Penghuni dihapus'); load() }
      catch (ex) { toast('error', errMsg(ex)) }
    }
  }

  const shown = items.filter((p) => (tab === 'aktif' ? p.aktif : !p.aktif) && p.nama.toLowerCase().includes(q.toLowerCase()))

  return (
    <div className="page">
      <div className="page-head fade-up">
        <div>
          <h1 className="display">Penghuni</h1>
          <p className="muted">{items.filter((p) => p.aktif).length} penghuni aktif</p>
        </div>
        <button className="btn primary" onClick={openAdd}><Icon name="plus" size={16} /> Tambah Penghuni</button>
      </div>

      <div className="toolbar fade-up">
        <div className="chips">
          <button className={`chip ${tab === 'aktif' ? 'active' : ''}`} onClick={() => setTab('aktif')}>Aktif</button>
          <button className={`chip ${tab === 'keluar' ? 'active' : ''}`} onClick={() => setTab('keluar')}>Sudah Keluar</button>
        </div>
        <div className="search-box"><Icon name="search" size={16} />
          <input placeholder="Cari nama penghuni…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>

      <div className="card table-card fade-up">
        {shown.length === 0 ? <Empty icon="users" title="Belum ada penghuni" desc="Klik 'Tambah Penghuni' untuk menambahkan." /> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Nama</th><th>Kamar</th><th>Telepon</th><th>Pekerjaan</th><th>Masuk</th><th>Status</th><th></th></tr></thead>
              <tbody>
                {shown.map((p) => (
                  <tr key={p.id}>
                    <td><div className="cell-user"><div className="avatar">{p.nama[0]}</div><b>{p.nama}</b></div></td>
                    <td><Badge tone="blue">{p.kamar_nomor}</Badge></td>
                    <td>{p.telepon || '—'}</td>
                    <td>{p.pekerjaan || '—'}</td>
                    <td>{tgl(p.tanggal_masuk)}</td>
                    <td>{p.aktif ? <Badge tone="green">Aktif</Badge> : <Badge tone="gray">Keluar {tgl(p.tanggal_keluar)}</Badge>}</td>
                    <td>
                      <div className="row-actions">
                        <button className="icon-btn" onClick={() => openEdit(p)} title="Edit"><Icon name="edit" size={15} /></button>
                        {p.aktif && <button className="icon-btn" title="Check-out" onClick={() => { setKeluar(p); setTglKeluar(hariIni()) }}><Icon name="logout" size={15} /></button>}
                        <button className="icon-btn danger" onClick={() => del(p)} title="Hapus"><Icon name="trash" size={15} /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal open={modal} onClose={() => setModal(false)} title={edit ? 'Edit Penghuni' : 'Tambah Penghuni'}>
        <form onSubmit={save}>
          <Field label="Nama Lengkap *"><input required value={form.nama} onChange={(e) => set('nama', e.target.value)} /></Field>
          <div className="form-grid">
            <Field label="Kamar *">
              <select required value={form.kamar_id} onChange={(e) => set('kamar_id', e.target.value)}>
                <option value="">— pilih kamar —</option>
                {kamars.filter((k) => k.status === 'aktif').map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.nomor} · {k.nama} ({k.terisi}/{k.kapasitas})
                  </option>
                ))}
              </select>
            </Field>
            <Field label="No. Telepon / WA"><input value={form.telepon} onChange={(e) => set('telepon', e.target.value)} placeholder="0812…" /></Field>
            <Field label="Pekerjaan"><input value={form.pekerjaan} onChange={(e) => set('pekerjaan', e.target.value)} /></Field>
            <Field label="Tanggal Masuk"><input type="date" value={form.tanggal_masuk} onChange={(e) => set('tanggal_masuk', e.target.value)} /></Field>
          </div>
          <div className="modal-actions">
            <button type="button" className="btn ghost" onClick={() => setModal(false)}>Batal</button>
            <button className="btn primary">{edit ? 'Simpan' : 'Tambah'}</button>
          </div>
        </form>
      </Modal>

      <Modal open={!!keluar} onClose={() => setKeluar(null)} title="Check-out Penghuni">
        {keluar && <>
          <p><b>{keluar.nama}</b> (Kamar {keluar.kamar_nomor}) akan ditandai keluar dan tidak lagi ditagih bulan berikutnya.</p>
          <Field label="Tanggal Keluar"><input type="date" value={tglKeluar} onChange={(e) => setTglKeluar(e.target.value)} /></Field>
          <div className="modal-actions">
            <button className="btn ghost" onClick={() => setKeluar(null)}>Batal</button>
            <button className="btn danger" onClick={prosesKeluar}>Proses Check-out</button>
          </div>
        </>}
      </Modal>
    </div>
  )
}