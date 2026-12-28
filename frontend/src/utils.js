export const rupiah = (n) => 'Rp ' + Math.round(n || 0).toLocaleString('id-ID')
export const hariIni = () => new Date().toISOString().slice(0, 10)
export const periodeIni = () => new Date().toISOString().slice(0, 7)

export const BULAN = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember']
export const BULAN_PENDEK = ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des']

export const periodeLabel = (p) => {
  if (!p) return '-'
  const [y, m] = p.split('-')
  return `${BULAN[parseInt(m) - 1]} ${y}`
}

export const tgl = (s) =>
  s ? new Date(s + (s.length === 7 ? '-01' : '')).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) : '-'

export const selisihHari = (a, b) => Math.round((new Date(b) - new Date(a)) / 86400000)

export const statusTagihan = (t) => {
  if (t.status === 'lunas') return { label: 'Lunas', tone: 'green' }
  if (t.status === 'nyicil') return { label: 'Nyicil', tone: 'blue' }
  return t.jatuh_tempo < hariIni() ? { label: 'Terlambat', tone: 'red' } : { label: 'Belum Bayar', tone: 'amber' }
}

export const salam = () => {
  const j = new Date().getHours()
  if (j < 11) return 'Selamat pagi'
  if (j < 15) return 'Selamat siang'
  if (j < 18) return 'Selamat sore'
  return 'Selamat malam'
}

export const waLink = (t, namaKos) => {
  const phone = (t.telepon || '').startsWith('0') ? '62' + t.telepon.slice(1) : t.telepon
  const telat = t.jatuh_tempo < hariIni()
  const teks = `Halo ${t.nama}, ini pengingat dari ${namaKos}. Tagihan kos Anda periode ${periodeLabel(t.periode)} sebesar *${rupiah(t.total)}* ${telat ? `sudah melewati jatuh tempo (${tgl(t.jatuh_tempo)})` : `akan jatuh tempo pada ${tgl(t.jatuh_tempo)}`}. Mohon segera melakukan pembayaran. Terima kasih 🙏`
  return `https://wa.me/${phone}?text=${encodeURIComponent(teks)}`
}

export const getNamaKos = () => {
  try {
    const raw = localStorage.getItem('pengaturan')
    if (raw) return JSON.parse(raw).nama_kos
  } catch {}
  return 'KosKita'
}

// Rekomendasi harga sewa otomatis berdasarkan pola nomor kamar + spesifikasi
export const rekomendasiHarga = (nomor, lantai = 1, kapasitas = 1, fasilitas = '') => {
  if (!nomor) return null
  const prefix = (nomor.trim().charAt(0) || 'A').toUpperCase()
  const base = { A: 950000, B: 1250000, C: 1700000, D: 1500000, E: 1500000, F: 1500000 }[prefix] || 1000000
  let harga = base
  if (lantai >= 2) harga += 100000
  if (kapasitas > 1) harga += 200000 * (kapasitas - 1)
  const f = (fasilitas || '').toLowerCase()
  if (f.includes('ac')) harga += 150000
  if (f.includes('km dalam') || f.includes('kamar mandi')) harga += 200000
  if (f.includes('balkon')) harga += 100000
  const kategori = { A: 'Standard', B: 'Deluxe', C: 'Premium' }[prefix] || 'Reguler'
  return { harga, kategori }
}