import React, { useEffect, useState } from 'react'
import { api, errMsg } from '../api'
import { Field, Icon, Loading, useToast } from '../components/ui'

export default function Pengaturan() {
  const [f, setF] = useState(null)
  const toast = useToast()
  
  useEffect(() => { 
    api.get('/pengaturan').then((r) => setF(r.data)) 
  }, [])
  
  if (!f) return <Loading />
  
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }))

  const save = async (e) => {
    e.preventDefault()
    try {
      await api.put('/pengaturan', f)
      // Simpan ke localStorage agar bisa dipakai di Laporan PDF/Excel
      localStorage.setItem('pengaturan', JSON.stringify(f))
      toast('success', 'Pengaturan tersimpan')
    } catch (ex) {
      toast('error', errMsg(ex))
    }
  }

  return (
    <div className="page">
      <div className="page-head fade-up">
        <div>
          <h1 className="display">Pengaturan</h1>
          <p className="muted">Identitas kos, tarif utilitas, dan tanggal jatuh tempo.</p>
        </div>
      </div>
      <div className="card fade-up" style={{ maxWidth: 640 }}>
        <form onSubmit={save}>
          <div className="form-grid">
            <Field label="Nama Kos"><input value={f.nama_kos} onChange={(e) => set('nama_kos', e.target.value)} /></Field>
            <Field label="Alamat"><input value={f.alamat} onChange={(e) => set('alamat', e.target.value)} /></Field>
            <Field label="Tarif Listrik (Rp/kWh)"><input type="number" value={f.tarif_listrik} onChange={(e) => set('tarif_listrik', e.target.value)} /></Field>
            <Field label="Tarif Air (Rp/m³)"><input type="number" value={f.tarif_air} onChange={(e) => set('tarif_air', e.target.value)} /></Field>
            <Field label="Tanggal Jatuh Tempo (tiap bulan)"><input type="number" min="1" max="28" value={f.jatuh_tempo} onChange={(e) => set('jatuh_tempo', e.target.value)} /></Field>
          </div>
          <button className="btn primary"><Icon name="check" size={16} /> Simpan Pengaturan</button>
        </form>
      </div>
    </div>
  )
}