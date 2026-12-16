import { Navigate, Route, Routes } from 'react-router'

import AdminPage from '@/pages/AdminPage'
import ParticipantPage from '@/pages/ParticipantPage'

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/admin" replace />} />
      <Route path="/admin" element={<AdminPage />} />
      <Route path="/santa/:token" element={<ParticipantPage />} />
      <Route path="*" element={<Navigate to="/admin" replace />} />
    </Routes>
  )
}
