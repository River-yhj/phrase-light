import { Fragment, type ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router'
import { Loading } from '../components/Status'
import { loginPath, useAuth } from './authContext'

/**
 * 로그인해야 볼 수 있는 화면(분석 노트)을 감싼다.
 * - 로그인 여부를 확인하는 동안은 요청을 보내지 않고 기다린다.
 * - 로그인하지 않았거나 세션이 끊기면(API 401 → 로그인 상태 비움) 로그인 페이지로 보내고, 로그인 후 이 주소로 돌아온다.
 * - 사용자가 바뀌면 key로 화면을 새로 만들어 이전 사람의 데이터가 남지 않게 한다.
 */
export default function RequireLogin({ children }: { children: ReactNode }) {
  const { status, user } = useAuth()
  const location = useLocation()

  if (status === 'checking') return <Loading />
  if (!user) return <Navigate to={loginPath(location.pathname + location.search)} replace />
  return <Fragment key={user.id}>{children}</Fragment>
}
