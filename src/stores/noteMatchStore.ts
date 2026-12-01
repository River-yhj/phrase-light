import { prisma } from "../lib/prisma.js";

/**
 * 노트에서 찾은 표현(노트 N:M 단어) 데이터 접근 — NoteMatch 모델의 조회.
 * 저장·삭제는 노트와 한 트랜잭션이어야 해서 noteStore의 중첩 쓰기가 맡는다.
 */

/** 한 사용자의 노트에서 이 단어가 나온 곳 — 최근 수정한 노트부터 */
export function findExamples(wordEntryId: string, userId: string, limit: number) {
  return prisma.noteMatch.findMany({
    where: { wordEntryId, note: { userId } },
    orderBy: [{ note: { updatedAt: "desc" } }, { start: "asc" }],
    take: limit,
    select: { start: true, end: true, note: { select: { id: true, title: true, text: true } } },
  });
}
