import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express, { type NextFunction, type Request, type Response } from "express";

/**
 * 화면(React 빌드 결과)을 API와 같은 서버에서 제공한다.
 * public/은 `npm run build:web`이 client/를 빌드해 만든다 — 직접 고치지 않는다.
 */

// ESM에는 __dirname이 없어서 직접 계산한다. src/middlewares와 dist/middlewares 모두 두 단계 위가 프로젝트 루트다
const currentDir = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(currentDir, "..", "..", "public");
const INDEX_FILE = path.join(PUBLIC_DIR, "index.html");

if (!existsSync(INDEX_FILE)) {
  console.warn("[web] public/index.html이 없습니다. npm run build:web으로 화면을 빌드해 주세요.");
}

/** 화면이 아니라 서버가 처리하는 경로 */
const SERVER_PATH = /^\/(?:api|uploads|health)(?:\/|$)/;

/** public/의 HTML·JS·CSS 파일 제공 */
export const webStatic = express.static(PUBLIC_DIR);

/**
 * /words/:id, /notes 같은 화면 주소로 바로 들어오거나 새로고침하면 index.html을 준다 (주소 해석은 react-router가 한다).
 * API·업로드 경로와 확장자가 있는 파일 요청은 건드리지 않는다 — 없는 API나 파일은 그대로 404가 된다.
 */
export function webFallback(req: Request, res: Response, next: NextFunction): void {
  const isPageRequest = req.method === "GET" || req.method === "HEAD";
  if (!isPageRequest || SERVER_PATH.test(req.path) || path.extname(req.path) !== "") {
    next();
    return;
  }
  res.sendFile(INDEX_FILE);
}
