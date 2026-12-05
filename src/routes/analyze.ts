import { Router } from "express";
import { analyzeText } from "../controllers/analyzeController.js";

export const analyzeRouter = Router();

// [고유 2] 문장 속 표현 찾기 — 로그인 없이 쓸 수 있다. 저장하지 않고 찾은 표현(위치·원문 형태·첫 뜻)만 돌려준다.
// 거부: 글이 문자열이 아니거나 공백뿐이거나 5,000자 초과면 400 (readText), 본문 자체가 너무 크면 413 (errorHandler)
analyzeRouter.post("/", analyzeText);
