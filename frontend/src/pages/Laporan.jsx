import React, { useEffect, useState } from 'react'
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import * as XLSX from 'xlsx'
import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'
import { api } from '../api'
import { Icon, Loading, useToast } from '../components/ui'
import { periodeLabel, rupiah } from '../utils'

const C = {
  green: [14, 97, 78], deep: [10, 36, 28], amber: [242, 163, 60], blue: [62, 124, 177],
  red: [212, 87, 59], ink: [23, 37, 31], muted: [99, 113, 106], line: [227, 232, 226], paper: [247, 250, 247],
}
const WHITE = [255, 255, 255]

const bacaProfil = () => {
  try {
    const p = JSON.parse(localStorage.getItem('pengaturan') || '{}')
    return { nama: p.nama_kos || 'KosKita', alamat: p.alamat || '' }
  } catch { return { nama: 'KosKita', alamat: '' } }
}

export default function Laporan() {
  const tahunNow = new Date().getFullYear()
  const [tahun, setTahun] = useState(tahunNow)
  const [lap, setLap] = useState(null)
  const [orient, setOrient] = useState('landscape')
  const [exporting, setExporting] = useState('')
  const toast = useToast()

  useEffect(() => {
    setLap(null)
    api.get(`/laporan?tahun=${tahun}`).then((r) => setLap(r.data)).catch(() => setLap(null))
  }, [tahun])

  /* ============================ EXPORT PDF ============================ */
  const exportPDF = async () => {
    if (!lap) return
    setExporting('pdf')
    await new Promise((r) => setTimeout(r, 60))
    try {
      const { nama, alamat } = bacaProfil()
      const doc = new jsPDF({ orientation: orient, unit: 'mm', format: 'a4' })
      const W = doc.internal.pageSize.getWidth()
      const H = doc.internal.pageSize.getHeight()
      const M = 14
      const cetak = new Date().toLocaleString('id-ID', { dateStyle: 'long', timeStyle: 'short' })

      const slimHeader = () => {
        doc.setFillColor(...C.deep); doc.rect(0, 0, W, 14, 'F')
        doc.setFillColor(...C.amber); doc.rect(0, 14, W, 1.2, 'F')
        doc.setTextColor(...WHITE); doc.setFont('helvetica', 'bold'); doc.setFontSize(10)
        doc.text(nama.toUpperCase(), M, 9)
        doc.setFont('helvetica', 'normal'); doc.setFontSize(8)
        doc.text(`Laporan Pemasukan ${tahun}`, W - M, 9, { align: 'right' })
      }

      /* --- Halaman 1: kop surat --- */
      doc.setFillColor(...C.green); doc.rect(0, 0, W, 34, 'F')
      doc.setFillColor(...C.amber); doc.rect(0, 34, W, 1.5, 'F')
      doc.setFillColor(...WHITE); doc.roundedRect(M, 9, 12, 12, 2, 2, 'F')
      doc.setTextColor(...C.green); doc.setFont('helvetica', 'bold'); doc.setFontSize(11)
      doc.text('K', M + 6, 17, { align: 'center' })
      doc.setTextColor(...WHITE); doc.setFontSize(18)
      doc.text(nama.toUpperCase(), M + 17, 16)
      doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5)
      doc.text('LAPORAN PEMASUKAN KOS', M + 17, 22)
      doc.setFontSize(8.5)
      doc.text(`Tahun ${tahun}  ·  Dicetak ${cetak}`, M + 17, 28)
      doc.setFontSize(8)
      doc.text(alamat || 'Sistem Manajemen Kos', W - M, 13, { align: 'right' })
      doc.text('Dokumen resmi pemilik kos', W - M, 18, { align: 'right' })

      /* --- Kartu ringkasan --- */
      const cards = [
        { label: 'TOTAL PEMASUKAN', val: rupiah(lap.total.pemasukan), c: C.green, dark: false },
        { label: 'RATA-RATA / BULAN', val: rupiah(lap.total.pemasukan / 12), c: C.blue, dark: false },
        { label: 'TAGIHAN DIBAYAR', val: `${lap.total.lunas} tagihan`, c: C.amber, dark: true },
        { label: 'TUNGGAKAN BERJALAN', val: rupiah(lap.tunggakan), c: C.red, dark: false },
      ]
      const gap = 4
      const cw = (W - 2 * M - 3 * gap) / 4
      cards.forEach((k, i) => {
        const x = M + i * (cw + gap)
        doc.setFillColor(...k.c); doc.roundedRect(x, 42, cw, 20, 2, 2, 'F')
        doc.setTextColor(...(k.dark ? C.ink : WHITE))
        doc.setFont('helvetica', 'bold'); doc.setFontSize(7)
        doc.text(k.label, x + 4, 48)
        doc.setFontSize(11)
        doc.text(k.val, x + 4, 56)
      })

      /* --- Tabel bulanan: auto-pagination, header berulang --- */
      const totStyle = { fontStyle: 'bold', fillColor: C.green, textColor: WHITE }
      autoTable(doc, {
        startY: 70,
        margin: { top: 20, left: M, right: M, bottom: 18 },
        head: [['Bulan', 'Tagihan', 'Lunas', 'Sewa', 'Listrik', 'Air', 'Pemasukan']],
        body: [
          ...lap.bulan.map((b) => [
            periodeLabel(b.periode), b.tagihan, b.lunas,
            rupiah(b.sewa), rupiah(b.listrik), rupiah(b.air), rupiah(b.pemasukan),
          ]),
          [
            { content: `TOTAL ${tahun}`, colSpan: 2, styles: totStyle },
            { content: String(lap.total.lunas), styles: { ...totStyle, halign: 'center' } },
            { content: rupiah(lap.total.sewa), styles: { ...totStyle, halign: 'right' } },
            { content: rupiah(lap.total.listrik), styles: { ...totStyle, halign: 'right' } },
            { content: rupiah(lap.total.air), styles: { ...totStyle, halign: 'right' } },
            { content: rupiah(lap.total.pemasukan), styles: { ...totStyle, halign: 'right' } },
          ],
        ],
        showHead: 'everyPage',
        pageBreak: 'auto',
        rowPageBreak: 'avoid',
        styles: { font: 'helvetica', fontSize: 8.5, cellPadding: 2.6, lineColor: C.line, lineWidth: 0.2, textColor: C.ink },
        headStyles: { fillColor: C.deep, textColor: WHITE, fontStyle: 'bold', fontSize: 8, cellPadding: 2.6 },
        alternateRowStyles: { fillColor: C.paper },
        columnStyles: {
          0: { cellWidth: 30, fontStyle: 'bold' },
          1: { cellWidth: 17, halign: 'center' },
          2: { cellWidth: 17, halign: 'center' },
          3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' },
          6: { halign: 'right', fontStyle: 'bold' },
        },
        didDrawPage: (d) => { if (d.pageNumber > 1) slimHeader() },
      })

      /* --- Catatan + tanda tangan: kolom terpisah, anti tumpang-tindih --- */
      const sigW = 60
      const sx = W - M - sigW
      const notesW = sx - 10 - M
      const notes = [
        'Pemasukan dihitung dari tagihan berstatus lunas (termasuk pelunasan cicilan) pada tanggal pembayaran.',
        'Tunggakan berjalan mencakup tagihan belum bayar dan cicilan yang belum lunas per tanggal cetak.',
        'Dokumen dihasilkan otomatis oleh KosKita; angka dapat ditelusuri pada menu Tagihan.',
      ]
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5)
      const wrapped = notes.map((t) => doc.splitTextToSize('•  ' + t, notesW))
      const namaLines = doc.splitTextToSize(nama, sigW - 8)
      const notesH = 5 + wrapped.reduce((a, l) => a + l.length * 4.2 + 1.6, 0)
      const sigH = 29 + namaLines.length * 4.2
      const blockH = Math.max(notesH, sigH) + 8

      let y = doc.lastAutoTable.finalY + 10
      if (y + blockH > H - 16) { doc.addPage(); slimHeader(); y = 24 }
      doc.setDrawColor(...C.line); doc.setLineWidth(0.3); doc.line(M, y, W - M, y)
      y += 6
      doc.setTextColor(...C.muted); doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5)
      doc.text('Catatan:', M, y)
      doc.setFont('helvetica', 'normal')
      let ny = y + 5
      wrapped.forEach((lines) => { doc.text(lines, M, ny); ny += lines.length * 4.2 + 1.6 })

      doc.setTextColor(...C.ink); doc.setFont('helvetica', 'bold'); doc.setFontSize(9)
      doc.text('Hormat kami,', sx, y)
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...C.muted)
      doc.text('Pemilik Kos', sx, y + 5)
      doc.setDrawColor(...C.ink); doc.setLineWidth(0.3); doc.line(sx, y + 24, sx + sigW - 8, y + 24)
      doc.setTextColor(...C.ink); doc.setFont('helvetica', 'bold'); doc.setFontSize(9)
      doc.text(namaLines, sx, y + 29)

      /* --- Footer nomor halaman di SEMUA halaman --- */
      const pages = doc.internal.getNumberOfPages()
      for (let i = 1; i <= pages; i++) {
        doc.setPage(i)
        doc.setDrawColor(...C.line); doc.setLineWidth(0.3); doc.line(M, H - 12, W - M, H - 12)
        doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(...C.muted)
        doc.text(`${nama} · Laporan Pemasukan ${tahun}`, M, H - 7)
        doc.text(`Halaman ${i} dari ${pages}`, W - M, H - 7, { align: 'right' })
      }

      doc.save(`Laporan-${nama.replace(/\s+/g, '-')}-${tahun}-${orient === 'landscape' ? 'lanskap' : 'potret'}.pdf`)
      toast('success', `PDF ${orient === 'landscape' ? 'lanskap' : 'potret'} ${pages} halaman berhasil dibuat`)
    } catch (e) {
      toast('error', 'Gagal membuat PDF: ' + (e?.message || e))
    } finally { setExporting('') }
  }

  /* ============================ EXPORT EXCEL ============================ */
  const exportExcel = async () => {
    if (!lap) return
    setExporting('xlsx')
    await new Promise((r) => setTimeout(r, 60))
    try {
      const { nama } = bacaProfil()
      const data = [
        [`LAPORAN PEMASUKAN ${nama.toUpperCase()} — TAHUN ${tahun}`],
        [`Dicetak: ${new Date().toLocaleString('id-ID')}`],
        [],
        ['Bulan', 'Tagihan', 'Lunas', 'Sewa', 'Listrik', 'Air', 'Total Pemasukan'],
        ...lap.bulan.map((b) => [periodeLabel(b.periode), b.tagihan, b.lunas, b.sewa, b.listrik, b.air, b.pemasukan]),
        [],
        ['TOTAL', '', lap.total.lunas, lap.total.sewa, lap.total.listrik, lap.total.air, lap.total.pemasukan],
        ['Rata-rata / bulan', '', '', '', '', '', Math.round(lap.total.pemasukan / 12)],
        ['Tunggakan berjalan', '', '', '', '', '', lap.tunggakan],
      ]
      const ws = XLSX.utils.aoa_to_sheet(data)
      ws['!cols'] = [{ wch: 20 }, { wch: 10 }, { wch: 10 }, { wch: 16 }, { wch: 16 }, { wch: 16 }, { wch: 20 }]
      ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 6 } }, { s: { r: 1, c: 0 }, e: { r: 1, c: 6 } }]
      const wb = XLSX.utils.book_new()
      XLSX.utils.book_append_sheet(wb, ws, `Laporan ${tahun}`)
      XLSX.writeFile(wb, `Laporan-${nama.replace(/\s+/g, '-')}-${tahun}.xlsx`)
      toast('success', 'Excel berhasil diunduh')
    } catch (e) {
      toast('error', 'Gagal membuat Excel: ' + (e?.message || e))
    } finally { setExporting('') }
  }

  if (!lap) return <Loading />

  return (
    <div className="page">
      <div className="page-head fade-up">
        <div>
          <h1 className="display">Laporan Pemasukan</h1>
          <p className="muted">Rekap pendapatan {tahun} — export PDF multi-halaman & Excel siap pembukuan.</p>
        </div>
        <div className="head-actions">
          <select className="input-month" value={tahun} onChange={(e) => setTahun(+e.target.value)}>
            {[tahunNow - 2, tahunNow - 1, tahunNow, tahunNow + 1].map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
          <div className="seg" role="group" aria-label="Orientasi PDF">
            <button className={orient === 'portrait' ? 'active' : ''} onClick={() => setOrient('portrait')}>Potret</button>
            <button className={orient === 'landscape' ? 'active' : ''} onClick={() => setOrient('landscape')}>Lanskap</button>
          </div>
          <button className="btn ghost" onClick={exportExcel} disabled={!!exporting}>
            <Icon name="chart" size={16} /> {exporting === 'xlsx' ? 'Menyiapkan…' : 'Excel'}
          </button>
          <button className="btn primary" onClick={exportPDF} disabled={!!exporting}>
            <Icon name="receipt" size={16} /> {exporting === 'pdf' ? 'Menyiapkan…' : 'PDF'}
          </button>
        </div>
      </div>

      <div className="stats">
        <div className="stat-card tone-green fade-up"><div className="stat-icon"><Icon name="wallet" size={20} /></div><div className="stat-value">{rupiah(lap.total.pemasukan)}</div><div className="stat-label">Total Pemasukan {tahun}</div></div>
        <div className="stat-card tone-blue fade-up" style={{ animationDelay: '.06s' }}><div className="stat-icon"><Icon name="chart" size={20} /></div><div className="stat-value">{rupiah(lap.total.pemasukan / 12)}</div><div className="stat-label">Rata-rata / Bulan</div></div>
        <div className="stat-card tone-amber fade-up" style={{ animationDelay: '.12s' }}><div className="stat-icon"><Icon name="check" size={20} /></div><div className="stat-value">{lap.total.lunas}</div><div className="stat-label">Tagihan Dibayar</div></div>
        <div className="stat-card tone-red fade-up" style={{ animationDelay: '.18s' }}><div className="stat-icon"><Icon name="clock" size={20} /></div><div className="stat-value">{rupiah(lap.tunggakan)}</div><div className="stat-label">Tunggakan Berjalan</div></div>
      </div>

      <div className="card fade-up">
        <div className="card-head"><h3>Pemasukan per Bulan</h3><span className="muted small">Sewa + Listrik + Air</span></div>
        <ResponsiveContainer width="100%" height={300}>
          <BarChart data={lap.bulan} margin={{ top: 10, left: 0, right: 10 }}>
            <CartesianGrid vertical={false} stroke="#E7EBE6" />
            <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={12} />
            <YAxis tickFormatter={(v) => (v / 1e6) + 'jt'} tickLine={false} axisLine={false} fontSize={12} width={44} />
            <Tooltip formatter={(v, n) => [rupiah(v), n]} />
            <Legend />
            <Bar dataKey="sewa" name="Sewa" stackId="a" fill="#14614E" />
            <Bar dataKey="listrik" name="Listrik" stackId="a" fill="#F2A33C" />
            <Bar dataKey="air" name="Air" stackId="a" fill="#3E7CB1" radius={[5, 5, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="card table-card fade-up">
        <div className="card-head"><h3>Rincian Bulanan</h3><span className="muted small">Klik PDF / Excel untuk export dokumen lengkap</span></div>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Bulan</th><th>Tagihan</th><th>Lunas</th><th>Sewa</th><th>Listrik</th><th>Air</th><th>Pemasukan</th></tr></thead>
            <tbody>
              {lap.bulan.map((b) => (
                <tr key={b.periode}>
                  <td><b>{periodeLabel(b.periode)}</b></td><td>{b.tagihan}</td><td>{b.lunas}</td>
                  <td>{rupiah(b.sewa)}</td><td>{rupiah(b.listrik)}</td><td>{rupiah(b.air)}</td>
                  <td><b>{rupiah(b.pemasukan)}</b></td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="total-row">
                <td><b>TOTAL {tahun}</b></td><td></td><td><b>{lap.total.lunas}</b></td>
                <td><b>{rupiah(lap.total.sewa)}</b></td><td><b>{rupiah(lap.total.listrik)}</b></td>
                <td><b>{rupiah(lap.total.air)}</b></td><td><b>{rupiah(lap.total.pemasukan)}</b></td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  )
}