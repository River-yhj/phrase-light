import { useCallback } from 'react'
import { Link, useLocation, useParams } from 'react-router'
import { getWord, type Definition, type MyExample } from '../api'
import { loginPath, useAuth } from '../auth/authContext'
import HighlightedText from '../components/HighlightedText'
import { ErrorMessage, Loading } from '../components/Status'
import { useAsync } from '../useAsync'
import { CC_BY_SA_URL, wiktionaryUrl } from '../wiktionary'

/**
 * 품사별로 묶는다. 품사가 처음 나온 순서와 품사 안의 정의 순서(사전 순서)를 그대로 유지한다.
 * 원래 순번(index)을 함께 들고 있어야 서버가 순번으로 준 definitionLinks와 맞출 수 있다.
 */
function groupByPartOfSpeech(definitions: Definition[]): [string, { text: string; index: number }[]][] {
  const groups = new Map<string, { text: string; index: number }[]>()
  definitions.forEach(({ partOfSpeech, text }, index) => {
    const list = groups.get(partOfSpeech)
    if (list) list.push({ text, index })
    else groups.set(partOfSpeech, [{ text, index }])
  })
  return [...groups.entries()]
}

export default function WordPage() {
  const { id = '' } = useParams()
  const { status, user } = useAuth()

  // myExamples는 로그인한 사람에 따라 달라진다. 로그인 여부를 알기 전에는 부르지 않고,
  // 로그인·로그아웃으로 사용자가 바뀌면 key가 바뀌어 다시 불러온다 (이전 사람의 용례가 남지 않게).
  if (status === 'checking') return <Loading />
  return <WordDetailView key={`${id}:${user?.id ?? ''}`} id={id} loggedIn={user !== null} />
}

function WordDetailView({ id, loggedIn }: { id: string; loggedIn: boolean }) {
  const load = useCallback((signal: AbortSignal) => getWord(id, signal), [id])
  const state = useAsync(load)

  if (state.status === 'loading') return <Loading />
  if (state.status === 'error') return <ErrorMessage error={state.error} notFound="단어를 찾을 수 없습니다." />

  const word = state.data

  return (
    <article>
      <header className="entry">
        <h1 className="entry__word">{word.word}</h1>

        {word.definitions === null ? (
          <p className="entry__missing">사전에서 찾을 수 없는 표현입니다</p>
        ) : (
          <>
            {groupByPartOfSpeech(word.definitions).map(([partOfSpeech, texts]) => (
              <section key={partOfSpeech} className="pos">
                <h2 className="pos__name">{partOfSpeech}</h2>
                <ol className="pos__list">
                  {texts.map(({ text, index }) => (
                    <li key={index}>
                      {/* 뜻 속에서 사전에 있는 다른 단어·숙어는 그 단어 상세로 가는 링크 */}
                      <HighlightedText
                        text={text}
                        ranges={word.definitionLinks[index] ?? []}
                        renderMark={(segment, link) => (
                          <Link to={`/words/${link.wordId}`} className="def-link" title={link.word}>
                            {segment}
                          </Link>
                        )}
                      />
                    </li>
                  ))}
                </ol>
              </section>
            ))}
            {/* Wiktionary 본문은 CC BY-SA — 뜻을 보여줄 때 출처와 라이선스를 함께 표시해야 한다 (decision-log) */}
            <p className="entry__source">
              출처:{' '}
              <a href={wiktionaryUrl(word.word)} target="_blank" rel="noreferrer">
                Wiktionary
              </a>{' '}
              (
              <a href={CC_BY_SA_URL} target="_blank" rel="noreferrer license">
                CC BY-SA
              </a>
              )
            </p>
          </>
        )}
      </header>

      <MyExamples examples={word.myExamples} loggedIn={loggedIn} />
    </article>
  )
}

/** 내 노트 속 용례 — 내 분석 노트에서 이 표현이 나온 문장 */
function MyExamples({ examples, loggedIn }: { examples: MyExample[]; loggedIn: boolean }) {
  const location = useLocation()

  return (
    <section className="examples" aria-labelledby="examples-title">
      <h2 id="examples-title" className="section-title">
        내 노트 속 용례
      </h2>

      {!loggedIn ? (
        <p className="examples__empty">
          <Link to={loginPath(location.pathname + location.search)}>로그인</Link>하면 내 분석 노트에서 이 표현이 쓰인
          문장을 모아 볼 수 있습니다.
        </p>
      ) : examples.length === 0 ? (
        <p className="examples__empty">아직 내 분석 노트에 이 표현이 나온 문장이 없습니다.</p>
      ) : (
        <ul className="examples__list">
          {examples.map((example, index) => (
            <li key={`${example.noteId}:${index}`} className="example">
              <p className="example__sentence">
                <HighlightedText text={example.sentence} ranges={[example]} />
              </p>
              <p className="example__note">
                <Link to={`/notes/${example.noteId}`}>{example.noteTitle}</Link>
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
