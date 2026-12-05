import { Router } from "express";
import {
  createWordEntry,
  getWordEntry,
  searchWordEntries,
} from "../controllers/wordEntryController.js";
import { requireAuth } from "../middlewares/requireAuth.js";

export const wordEntryRouter = Router();

// 단어 검색 — 로그인 없이 쓸 수 있다. 검색어로 시작하는 단어 먼저, 남은 자리에 포함하는 단어
wordEntryRouter.get("/", searchWordEntries);
// [고유 1] 사전 자동 연동 — 등록은 로그인 필요(401). 같은 단어가 있으면 200, 없으면 Wiktionary 뜻을 받아 201
wordEntryRouter.post("/", requireAuth, createWordEntry);
// 단어 상세 — 로그인했으면 [고유 3] 내 노트 속 용례(myExamples)도 함께 준다. 없는 id는 404
wordEntryRouter.get("/:id", getWordEntry);
// 뜻은 한 번 저장하면 고정한다 — 수정·삭제 라우트를 일부러 두지 않아서 PATCH·DELETE 요청은 404
