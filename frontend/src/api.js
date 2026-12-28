import axios from 'axios'

export const api = axios.create({ baseURL: '/api' })

api.interceptors.request.use((cfg) => {
  const t = localStorage.getItem('token')
  if (t) cfg.headers.Authorization = `Bearer ${t}`
  return cfg
})

api.interceptors.response.use(
  (r) => r,
  (e) => {
    if (e.response?.status === 401 && !e.config?.url?.includes('auth/login')) {
      localStorage.removeItem('token')
      localStorage.removeItem('nama')
      window.location.href = '/login'
    }
    return Promise.reject(e)
  }
)

export const errMsg = (e) => e?.response?.data?.error || 'Terjadi kesalahan. Coba lagi.'