import { Prisma, type WordEntry } from "@prisma/client";
import type { Definition } from "../lib/dictionary.js";
import { authorSelect, prisma } from "../lib/prisma.js";

/** 단어(사전) 데이터 접근 — WordEntry 모델의 질의는 모두 여기에 둔다 */

const wordSummarySelect = { id: true, word: true, definitions: true, createdAt: true } as const;

/** 최근 등록순 */
export function findRecent(limit: number) {
  return prisma.wordEntry.findMany({
    orderBy: { createdAt: "desc" },
    take: limit,
    select: wordSummarySelect,
  });
}

/**
 * 검색 — term으로 시작하는 단어(정확히 같은 단어가 맨 앞)를 먼저, 남은 자리에 term을 포함한 단어를 채운다.
 * 사전이 커도 "ice"를 찾았을 때 accomplice 같은 단어에 밀려 ice가 잘리지 않게 한다.
 */
export async function search(term: string, limit: number) {
  const startsWith = await prisma.wordEntry.findMany({
    where: { word: { startsWith: term } },
    orderBy: { word: "asc" },
    take: limit,
    select: wordSummarySelect,
  });
  const remaining = limit - startsWith.length;
  if (remaining <= 0) return startsWith;

  const contains = await prisma.wordEntry.findMany({
    where: { word: { contains: term }, NOT: { word: { startsWith: term } } },
    orderBy: { word: "asc" },
    take: remaining,
    select: wordSummarySelect,
  });
  return [...startsWith, ...contains];
}

/** 상세 — 등록자의 id·이름을 함께 준다 */
export function findById(id: string) {
  return prisma.wordEntry.findUnique({ where: { id }, include: { user: { select: authorSelect } } });
}

export function findByWord(word: string): Promise<WordEntry | null> {
  return prisma.wordEntry.findUnique({ where: { word } });
}

/** 여러 단어의 뜻을 한 번에 (단어 수만큼 질의하지 않도록) */
export function findDefinitionsByIds(ids: string[]) {
  return prisma.wordEntry.findMany({ where: { id: { in: ids } }, select: { id: true, definitions: true } });
}

/** 문장 분석 색인용 — 등록된 표제어 전체 */
export function findAllWords() {
  return prisma.wordEntry.findMany({ select: { id: true, word: true } });
}

/** 사전이 바뀌었는지 확인하는 값 — 단어 수와 마지막 등록 시각 */
export async function getStats(): Promise<{ count: number; lastCreatedAt: Date | null }> {
  const stats = await prisma.wordEntry.aggregate({ _count: { _all: true }, _max: { createdAt: true } });
  return { count: stats._count._all, lastCreatedAt: stats._max.createdAt };
}

/** 같은 word가 이미 있으면 고유 제약 위반(P2002)으로 실패한다 */
export function create(word: string, definitions: Definition[] | null, userId: string): Promise<WordEntry> {
  return prisma.wordEntry.create({
    // Json 컬럼에 DB NULL을 넣으려면 null 대신 Prisma.DbNull을 써야 한다
    data: { word, definitions: definitions ?? Prisma.DbNull, userId },
  });
}

/**
 * 비어 있는 뜻만 채우고 저장된 뜻을 돌려준다. 조건부 갱신이라
 * 그사이 다른 요청이 먼저 채웠다면 아무것도 바꾸지 않는다 (definitions 고정 원칙).
 */
export async function fillDefinitions(id: string, definitions: Definition[]): Promise<Prisma.JsonValue> {
  await prisma.wordEntry.updateMany({
    where: { id, definitions: { equals: Prisma.DbNull } },
    data: { definitions },
  });
  const current = await prisma.wordEntry.findUnique({ where: { id }, select: { definitions: true } });
  return current?.definitions ?? null;
}
