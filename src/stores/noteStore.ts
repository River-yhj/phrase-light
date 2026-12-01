import type { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma.js";

/**
 * 분석 노트 데이터 접근 — Note 모델의 질의는 모두 여기에 둔다.
 * 소유권은 확인하지 않는다: 라우터의 requireNoteReader·requireNoteOwner가 먼저 확인한다.
 */

/** 노트와 함께 저장할 찾은 표현 */
export type NewNoteMatch = Prisma.NoteMatchCreateManyNoteInput;

/** 노트 상세에 싣는 찾은 표현 — 원문 순서대로 */
const noteDetailInclude = {
  matches: {
    orderBy: { start: "asc" },
    select: {
      id: true,
      matchedText: true,
      start: true,
      end: true,
      wordEntry: { select: { id: true, word: true, definitions: true } },
    },
  },
} satisfies Prisma.NoteInclude;

export type NoteWithMatches = Prisma.NoteGetPayload<{ include: typeof noteDetailInclude }>;

/** 전달한 항목만 바꾼다. 원문과 찾은 표현은 어긋나지 않도록 항상 함께 바꾼다 */
export type NoteChanges = {
  title?: string;
  content?: { text: string; matches: NewNoteMatch[] };
  /** null이면 사진을 뺀다 */
  sourceImageUrl?: string | null;
};

/** 내 노트 목록 — 최근 수정순. q가 있으면 제목에서 찾는다 (대소문자 무시) */
export function findByUser(userId: string, q: string | null, limit: number) {
  return prisma.note.findMany({
    where: {
      userId,
      ...(q ? { title: { contains: q, mode: "insensitive" } } : {}),
    },
    orderBy: { updatedAt: "desc" },
    take: limit,
    select: {
      id: true,
      title: true,
      text: true,
      sourceImageUrl: true,
      createdAt: true,
      updatedAt: true,
      _count: { select: { matches: true } },
    },
  });
}

export function findById(id: string): Promise<NoteWithMatches | null> {
  return prisma.note.findUnique({ where: { id }, include: noteDetailInclude });
}

/** 작성자 확인용 */
export function findOwner(id: string): Promise<{ userId: string } | null> {
  return prisma.note.findUnique({ where: { id }, select: { userId: true } });
}

/** 사진을 바꾸거나 뺄 때 지울 이전 파일 확인용 */
export function findSourceImage(id: string): Promise<{ sourceImageUrl: string | null } | null> {
  return prisma.note.findUnique({ where: { id }, select: { sourceImageUrl: true } });
}

/** 노트와 찾은 표현을 한 번에 저장한다 (중첩 쓰기라 하나라도 실패하면 모두 저장되지 않는다) */
export function create(data: {
  title: string;
  text: string;
  sourceImageUrl: string | null;
  userId: string;
  matches: NewNoteMatch[];
}): Promise<NoteWithMatches> {
  const { matches, ...note } = data;
  return prisma.note.create({
    data: { ...note, matches: { createMany: { data: matches } } },
    include: noteDetailInclude,
  });
}

export function update(id: string, changes: NoteChanges): Promise<NoteWithMatches> {
  const data: Prisma.NoteUpdateInput = {};
  if (changes.title !== undefined) data.title = changes.title;
  if (changes.content !== undefined) {
    data.text = changes.content.text;
    // 한 번의 update 안에서 기존 표현을 지우고 새로 만든다 (Prisma가 중첩 쓰기를 한 트랜잭션으로 처리)
    data.matches = { deleteMany: {}, createMany: { data: changes.content.matches } };
  }
  if (changes.sourceImageUrl !== undefined) data.sourceImageUrl = changes.sourceImageUrl;

  return prisma.note.update({ where: { id }, data, include: noteDetailInclude });
}

/** 찾은 표현은 DB의 onDelete: Cascade로 함께 지워진다. 지울 사진 파일을 알 수 있게 경로를 돌려준다 */
export function remove(id: string): Promise<{ sourceImageUrl: string | null }> {
  return prisma.note.delete({ where: { id }, select: { sourceImageUrl: true } });
}
