import { useState } from "react";
import { useNavigate } from 'react-router-dom'
import api from '../services/api.js'
import './login.css'

export default function Login() {
  const navigate = useNavigate()
  const [formData, setFormData] = useState({ email: '', password: '' })
  const [status, setStatus] = useState('idle') // idle | loading | success | error
  const [error, setError] = useState('')

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value })
  }

  const loginAsStudent = (data) => {
    const { token, student } = data
    localStorage.setItem('token', token)
    localStorage.setItem(
      'user',
      JSON.stringify({
        role: 'student',
        _id: student._id,
        name: student.name,
        email: student.email,
        branch: student.branch,
        rollNo: student.rollNo,
        slotNumber: student.slotNumber,
        batch: student.batch,
        profileImage: student.profileImage,
      })
    )
    sessionStorage.setItem('showIntro', true)
    setStatus('success')
    setTimeout(() => navigate('/home'), 700)
  }

  const loginAsFaculty = (data) => {
    const { token, faculty } = data
    localStorage.setItem('token', token)
    localStorage.setItem(
      'user',
      JSON.stringify({
        role: 'faculty',
        _id: faculty._id,
        name: faculty.name,
        email: faculty.email,
        department: faculty.department,
        phoneNo: faculty.phoneNo,
        photo: faculty.photo,
        teacherNo: faculty.teacherNo,
      })
    )
    sessionStorage.setItem('showIntro', true)
    setStatus('success')
    // Faculty land on /schedule — the faculty timetable + live attendance
    // controls (start/view/manage/end session) render there once a faculty
    // account is detected.
    setTimeout(() => navigate('/schedule'), 700)
  }

  const showLoginError = (err) => {
    const message =
      err.response?.data?.error ||
      'Login failed. Please check your email and password.'
    setError(message)
    setStatus('idle')
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (status === 'loading' || status === 'success') return
    setError('')
    setStatus('loading')

    const { email, password } = formData

    // Auto-detect: try the student account first. Route is mounted at
    // /api/admin (see server.js: app.use('/api/admin', studentRoutes)).
    try {
      const res = await api.post('/api/admin/student-login', { email, password })
      loginAsStudent(res.data)
      return
    } catch (studentErr) {
      // Only "no matching student" (401) should fall through to a faculty
      // attempt — a real server/network error should surface immediately
      // rather than being hidden behind a second, unrelated request.
      if (studentErr.response?.status !== 401) {
        showLoginError(studentErr)
        return
      }
    }

    // Not a student — try the same credentials against the faculty account.
    try {
      const res = await api.post('/api/faculty/login', { email, password })
      loginAsFaculty(res.data)
    } catch (facultyErr) {
      showLoginError(facultyErr)
    }
  }

  return (
    <div className="login-screen">
      <div className="video-layer">
        <video
          autoPlay muted loop playsInline
          src="/media/stellar-scroll-60fps.mp4"
          style={{ transform: 'translateZ(0) scale(1.015)' }}
        />
      </div>
      <div className="cosmic-wash login-wash" />
      <div className="starfield" aria-hidden="true">
        {Array.from({ length: 60 }, (_, i) => ({
          id: i,
          left: `${(i * 41.3) % 100}%`,
          top: `${(i * 67.7) % 100}%`,
          size: 1 + (i % 3),
          delay: `${(i % 9) * -0.55}s`,
        })).map((s) => (
          <i key={s.id} style={{ left: s.left, top: s.top, width: s.size, height: s.size, animationDelay: s.delay }} />
        ))}
      </div>

      <div className="login-wrap">
        <div className="login-card">
          <img src="/media/frosh-logo.png" alt="FROSH" className="login-logo" />

          <form onSubmit={handleSubmit}>
            <label>
              <span>Email</span>
              <input
                type="email" name="email" placeholder="Enter email"
                value={formData.email} onChange={handleChange}
                autoComplete="username"
              />
            </label>
            <label>
              <span>Password</span>
              <input
                type="password" name="password" placeholder="Enter password"
                value={formData.password} onChange={handleChange}
                autoComplete="current-password"
              />
            </label>

            {error && <p className="login-error">{error}</p>}

            <button type="submit" className="login-submit" disabled={status !== 'idle'}>
              {status === 'idle' && 'Log in'}
              {status === 'loading' && 'Logging in…'}
              {status === 'success' && "You're in ✓"}
            </button>
            <a href="#" className="forgot-link" onClick={(e) => e.preventDefault()}>Forgot password?</a>
          </form>
        </div>
      </div>
    </div>
  )
}
