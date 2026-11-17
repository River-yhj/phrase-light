import { useState } from 'react'
import { Link, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router'
import { displayName, loginPath, useAuth } from './auth/authContext'
import RequireLogin from './auth/RequireLogin'
import AnalyzePage from './pages/AnalyzePage'
import HomePage from './pages/HomePage'
import LoginPage from './pages/LoginPage'
import NoteDetailPage from './pages/NoteDetailPage'
import { EditNotePage, NewNotePage } from './pages/NoteFormPage'
import NotesPage from './pages/NotesPage'
import NotFoundPage from './pages/NotFoundPage'
import WordPage from './pages/WordPage'

export default function App() {
  return (
    <div className="layout">
      <header className="site-header">
        <div className="site-header__brand">
          <Link to="/" className="brand">
            PhraseLight
          </Link>
          <span className="tagline">문장 속 영어 표현 사전</span>
        </div>
        <nav className="main-nav" aria-label="주요 메뉴">
          <NavLink to="/" end>
            단어 검색
          </NavLink>
          <NavLink to="/analyze">문장 분석</NavLink>
          <NavLink to="/notes">내 노트</NavLink>
        </nav>
        <AuthNav />
      </header>

      <main className="content">
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/analyze" element={<AnalyzePage />} />
          <Route path="/login" element={<LoginPage />} />
          {/* 분석 노트는 작성자만 볼 수 있다 — 로그인하지 않았으면 로그인 후 이 주소로 돌아온다 */}
          <Route path="/notes" element={<RequireLogin><NotesPage /></RequireLogin>} />
          <Route path="/notes/new" element={<RequireLogin><NewNotePage /></RequireLogin>} />
          <Route path="/notes/:id" element={<RequireLogin><NoteDetailPage /></RequireLogin>} />
          <Route path="/notes/:id/edit" element={<RequireLogin><EditNotePage /></RequireLogin>} />
          <Route path="/words/:id" element={<WordPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </main>

      {/* 단어 뜻은 Wiktionary(CC BY-SA)에서 가져온다 — 단어 상세에는 항목별 출처 링크가 따로 있다 */}
      <footer className="site-footer">
        단어 뜻은 Wiktionary에서 가져오며 CC BY-SA 라이선스를 따릅니다.
      </footer>
    </div>
  )
}

/** 헤더 오른쪽 — 비로그인이면 "로그인", 로그인이면 이름과 "로그아웃" */
function AuthNav() {
  const { status, user, logout } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [loggingOut, setLoggingOut] = useState(false)

  // 로그인 여부를 확인하는 동안은 버튼을 그리지 않는다 (로그인 → 이름으로 깜빡이며 바뀌는 것 방지)
  if (status === 'checking') return <div className="auth-nav" aria-hidden="true" />

  if (!user) {
    return (
      <div className="auth-nav">
        <Link to={loginPath(location.pathname + location.search)} className="button button--small">
          로그인
        </Link>
      </div>
    )
  }

  async function handleLogout() {
    setLoggingOut(true)
    await logout()
    setLoggingOut(false)
    navigate('/')
  }

  return (
    <div className="auth-nav">
      <span className="auth-nav__name">{displayName(user)}</span>
      <button type="button" className="button button--small button--ghost" onClick={handleLogout} disabled={loggingOut}>
        로그아웃
      </button>
    </div>
  )
}
