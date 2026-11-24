/**
 * 시드 데이터 — `npm run reset`(DB 초기화 → migrations → 이 파일) 또는 `npm run seed`
 *
 * - 기본 사전 1만 개(자주 쓰는 영어 단어 + 숙어 54개): 문장 분석기는 사전에 등록된 표현만 찾으므로 미리 넣어 둔다.
 *   뜻은 Wiktionary(CC BY-SA)에서 받아 prisma/seed-dictionary.json에 고정했다.
 *   평가 환경의 네트워크와 상관없이 항상 같은 결과가 나오도록 시드 때는 외부 API를 부르지 않는다.
 * - 테스트 사용자 A·B: requests.http와 화면 평가용. 비밀번호는 bcrypt로 저장한다 (실제 계정이 아님).
 * - 분석 노트: id를 고정해 requests.http가 npm run reset 직후 바로 쓸 수 있게 한다.
 * - 있는 데이터는 덮어쓰거나 지우지 않는다. 지우는 일은 `npm run reset`만 한다.
 */
import "dotenv/config";
import { readFileSync } from "node:fs";
import { Prisma } from "@prisma/client";
import { buildPhraseIndex, findPhrases } from "../src/lib/analyzer.js";
import { hashPassword } from "../src/lib/auth.js";
import { prisma } from "../src/lib/prisma.js";
import { normalizeWord } from "../src/lib/wordEntries.js";

const WORD_BATCH_SIZE = 1_000;

const DICTIONARY_USER ={ provider: "seed", providerId: "dictionary", name: "PhraseLight 기본 사전" } as const;

/** 테스트 전용 계정 — 설명 문서와 requests.http에 같은 값을 적는다 */
const TEST_PASSWORD = "pass1234";
const TEST_USERS = [
  { id: "seed-user-a", email: "usera@phraselight.test", name: "사용자 A" },
  { id: "seed-user-b", email: "userb@phraselight.test", name: "사용자 B" },
] as const;

const SEED_NOTES = [
  {
    id: "seed-note-a-1",
    userId: "seed-user-a",
    title: "Workshop Reading",
    text: "On the first day of the workshop, nobody wanted to speak. Then Daniel told a silly story, and that finally broke the ice.",
  },
  {
    id: "seed-note-a-2",
    userId: "seed-user-a",
    title: "Project Diary",
    text: "A short joke can break the ice. The project was hard, but we decided to bite the bullet. Our report hit the nail on the head.",
  },
  {
    id: "seed-note-b-1",
    userId: "seed-user-b",
    title: "Office Story",
    text: "My old printer finally kicked the bucket, so we had to call it a day.",
  },
] as const;

type SeedDictionary = { words: Record<string, Prisma.InputJsonValue | null> };

function readDictionary(): SeedDictionary {
  const url = new URL("./seed-dictionary.json", import.meta.url);
  return JSON.parse(readFileSync(url, "utf8")) as SeedDictionary;
}

/** "lose one's temper" → "seed-word-lose-one-s-temper" (requests.http에서 쓰는 고정 id) */
function seedWordId(word: string): string {
  return `seed-word-${word.replace(/[^a-z0-9]+/g, "-")}`;
}

async function main(): Promise<void> {
  const dictionaryUser = await prisma.user.upsert({
    where: { provider_providerId: { provider: DICTIONARY_USER.provider, providerId: DICTIONARY_USER.providerId } },
    update: {},
    create: { ...DICTIONARY_USER },
  });

  const passwordHash = await hashPassword(TEST_PASSWORD);
  for (const user of TEST_USERS) {
    await prisma.user.upsert({
      where: { email: user.email },
      update: {},
      create: { ...user, passwordHash, provider: "local" },
    });
  }

  // 1만 개를 한 건씩 넣으면 클라우드 DB에서 오래 걸리므로 묶어서 넣는다.
  // skipDuplicates — 이미 있는 단어의 뜻은 절대 덮어쓰지 않는다 (definitions 고정 원칙)
  const entries = Object.entries(readDictionary().words);
  for (let from = 0; from < entries.length; from += WORD_BATCH_SIZE) {
    const data = entries.slice(from, from + WORD_BATCH_SIZE).map(([raw, definitions]) => {
      const word = normalizeWord(raw);
      return { id: seedWordId(word), word, definitions: definitions ?? Prisma.DbNull, userId: dictionaryUser.id };
    });
    await prisma.wordEntry.createMany({ data, skipDuplicates: true });
  }

  // 노트의 찾은 표현은 API와 같은 분석기로 계산한다
  const index = buildPhraseIndex(await prisma.wordEntry.findMany({ select: { id: true, word: true } }));
  for (const note of SEED_NOTES) {
    const matches = findPhrases(note.text, index).map(({ entryId, matchedText, start, end }) => ({
      wordEntryId: entryId,
      matchedText,
      start,
      end,
    }));
    await prisma.note.upsert({
      where: { id: note.id },
      update: {},
      create: { ...note, matches: { createMany: { data: matches } } },
    });
  }

  console.log(`시드 완료: 사전 ${entries.length}개, 테스트 사용자 ${TEST_USERS.length}명, 노트 ${SEED_NOTES.length}개`);
}

main()
  .catch((error: unknown) => {
    console.error("[seed] 실패:", error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
