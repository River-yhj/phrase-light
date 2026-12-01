import type { NextFunction, Request, Response } from "express";
import { readString } from "../lib/body.js";
import passport from "../lib/passport.js";

/**
 * 로그인 본문 확인 — authenticateLocal보다 먼저 붙인다.
 * passport-local은 본문에 값이 없으면 주소의 쿼리 문자열에서 읽으므로, 본문에 문자열로 있는 요청만 넘긴다.
 */
export function requireCredentials(req: Request, res: Response, next: NextFunction): void {
  const email = readString(req.body, "email")?.trim();
  const password = readString(req.body, "password");
  if (!email || !password) {
    res.status(400).json({ message: "email과 password가 필요합니다." });
    return;
  }
  next();
}

/**
 * LocalStrategy(lib/passport.ts)로 이메일·비밀번호를 확인하고 세션을 발급한다 (req.login → serializeUser).
 * 기본 실패 응답은 글자 "Unauthorized"라서, 화면이 읽을 수 있게 콜백으로 JSON을 응답한다.
 */
export function authenticateLocal(req: Request, res: Response, next: NextFunction): void {
  const authenticate = passport.authenticate("local", (error: unknown, user: Express.User | false) => {
    if (error) return next(error);
    if (!user) {
      res.status(401).json({ message: "email 또는 password가 올바르지 않습니다." });
      return;
    }
    req.login(user, next);
  });
  authenticate(req, res, next);
}
