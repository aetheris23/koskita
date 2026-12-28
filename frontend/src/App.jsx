import React from 'react'
import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom'
import { ConfirmProvider, ToastProvider } from './components/ui'
import Layout from './components/Layout'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import Kamar from './pages/Kamar'
import Penghuni from './pages/Penghuni'
import Tagihan from './pages/Tagihan'
import Meteran from './pages/Meteran'
import Pengingat from './pages/Pengingat'
import Laporan from './pages/Laporan'
import Pengaturan from './pages/Pengaturan'

function Private() {
  return localStorage.getItem('token') ? <Outlet /> : <Navigate to="/login" replace />
}

export default function App() {
  return (
    <ToastProvider>
      <ConfirmProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route element={<Private />}>
              <Route element={<Layout />}>
                <Route path="/dashboard" element={<Dashboard />} />
                <Route path="/kamar" element={<Kamar />} />
                <Route path="/penghuni" element={<Penghuni />} />
                <Route path="/tagihan" element={<Tagihan />} />
                <Route path="/meteran" element={<Meteran />} />
                <Route path="/pengingat" element={<Pengingat />} />
                <Route path="/laporan" element={<Laporan />} />
                <Route path="/pengaturan" element={<Pengaturan />} />
              </Route>
            </Route>
            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
        </BrowserRouter>
      </ConfirmProvider>
    </ToastProvider>
  )
}