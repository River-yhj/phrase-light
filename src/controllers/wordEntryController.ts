import { Prisma } from "@prisma/client";
import type { Request, Response } from "express";
import type { IdParams } from "../types/params.js";
import { getUserId } from "../lib/auth.js";
import { readTrimmedString } from "../lib/body.js";
import { extractSentence, findPhrases } from "../lib/analyzer.js";
import { definitionTexts, retryFetchDefinitions } from "../lib/dictionary.js";
import { getPhraseIndex } from "../lib/phraseIndex.js";
import { authorSelect, prisma } from "../lib/prisma.js";
import { MAX_WORD_LENGTH, findOrCreateWordEntry, normalizeWord } from "../lib/wordEntries.js";

const SEARCH_LIMIT = 20;
const EXAMPLE_LIMIT = 20;

/**
 * POST /api/words — find-or-create (규칙은 lib/wordEntries.ts — 시드 스크립트와 공유)
 * 같은 단어가 이미 있으면 그대로 200으로 돌려주고, 없으면 사전에서 뜻을 채워 201로 생성한다.
 * definitions는 생성 시점에만 채우는 고정값이라 수정 API를 두지 않는다.
 */
export async function createWordEntry(req: Request, res: Response): Promise<void> {
  const raw = readTrimmedString(req.body, "word");
  if (!raw) {
    res.status(400).json({ message: "word가 필요합니다." });
    return;
  }
  const word = normalizeWord(raw);
  if (word.length > MAX_WORD_LENGTH) {
    res.status(400).json({ message: `word는 ${MAX_WORD_LENGTH}자 이하여야 합니다.` });
    return;
  }

  const { entry, created } = await findOrCreateWordEntry(word, getUserId(req));
  res.status(created ? 201 : 200).json({ word: entry, created });
}

const wordSummarySelect = { id: true, word: true, definitions: true, createdAt: true } as const;

/**
 * GET /api/words?q=검색어 — q가 없으면 최근 등록순.
 * q가 있으면 그 말로 시작하는 단어(정확히 같은 단어가 맨 앞)를 먼저, 남은 자리에 그 말을 포함한 단어를 보여준다.
 * 사전이 커도 "ice"를 찾았을 때 accomplice 같은 단어에 밀려 ice가 잘리지 않게 한다.
 */
export async function searchWordEntries(req: Request, res: Response): Promise<void> {
  const q = readTrimmedString(req.query, "q");

  if (!q) {
    const words = await prisma.wordEntry.findMany({
      orderBy: { createdAt: "desc" },
      take: SEARCH_LIMIT,
      select: wordSummarySelect,
    });
    res.json({ words });
    return;
  }

  const term = normalizeWord(q);
  const startsWith = await prisma.wordEntry.findMany({
    where: { word: { startsWith: term } },
    orderBy: { word: "asc" },
    take: SEARCH_LIMIT,
    select: wordSummarySelect,
  });
  const remaining = SEARCH_LIMIT - startsWith.length;
  const contains =
    remaining > 0
      ? await prisma.wordEntry.findMany({
          where: { word: { contains: term }, NOT: { word: { startsWith: term } } },
          orderBy: { word: "asc" },
          take: remaining,
          select: wordSummarySelect,
        })
      : [];

  res.json({ words: [...startsWith, ...contains] });
}

/**
 * GET /api/words/:id — 단어 상세 + 내 노트 속 용례(myExamples) + 뜻 속 단어 링크(definitionLinks)
 * myExamples는 로그인 사용자의 분석 노트 중 이 표현이 나온 문장이다 (최근 수정한 노트부터, 최대 20개).
 * 비로그인이면 빈 배열.
 */
export async function getWordEntry(req: Request<IdParams>, res: Response): Promise<void> {
  const word = await prisma.wordEntry.findUnique({
    where: { id: req.params.id },
    include: { user: { select: authorSelect } },
  });

  if (!word) {
    res.status(404).json({ message: "단어를 찾을 수 없습니다." });
    return;
  }

  // 등록 당시 사전 조회가 실패해 definitions가 비어 있으면 한 번 더 시도해 채운다.
  // 이미 값이 있는 단어는 절대 다시 조회하거나 덮어쓰지 않는다 (definitions 고정 원칙).
  if (word.definitions === null) {
    const definitions = await retryFetchDefinitions(word.word);
    if (definitions) {
      // 조건부 갱신: 그사이 다른 요청이 먼저 채웠다면 아무것도 바꾸지 않는다
      await prisma.wordEntry.updateMany({
        where: { id: word.id, definitions: { equals: Prisma.DbNull } },
        data: { definitions },
      });
      const current = await prisma.wordEntry.findUnique({
        where: { id: word.id },
        select: { definitions: true },
      });
      word.definitions = current?.definitions ?? null;
    }
  }

  const myMatches = req.isAuthenticated()
    ? await prisma.noteMatch.findMany({
        where: { wordEntryId: word.id, note: { userId: req.user.id } },
        orderBy: [{ note: { updatedAt: "desc" } }, { start: "asc" }],
        take: EXAMPLE_LIMIT,
        select: { start: true, end: true, note: { select: { id: true, title: true, text: true } } },
      })
    : [];
  const myExamples = myMatches.map(({ start, end, note }) => {
    const excerpt = extractSentence(note.text, start, end);
    return { noteId: note.id, noteTitle: note.title, sentence: excerpt.sentence, start: excerpt.start, end: excerpt.end };
  });

  // 뜻 문장 속에서 사전에 있는 다른 단어·숙어를 찾아 링크 위치를 함께 준다 (문장 분석기와 같은 규칙:
  // 기본 단어 제외, 활용형은 원형으로). definitionLinks[i]는 definitions[i]의 링크들이고, 자기 자신은 뺀다.
  const index = await getPhraseIndex();
  const definitionLinks = definitionTexts(word.definitions).map((text) =>
    findPhrases(text, index)
      .filter((match) => match.entryId !== word.id)
      .map(({ entryId, word: linked, start, end }) => ({ wordId: entryId, word: linked, start, end }))
  );

  res.json({ word: { ...word, myExamples, definitionLinks } });
}
