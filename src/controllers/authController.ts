import type { NextFunction, Request, Response } from "express";
import { hashPassword, normalizeEmail } from "../lib/auth.js";
import { readString } from "../lib/body.js";
import * as userStore from "../stores/userStore.js";

const MIN_PASSWORD_LENGTH = 8;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** POST /api/auth/register — 로컬 가입 (email 필수) */
export async function register(req: Request, res: Response, next: NextFunction): Promise<void> {
  const email = normalizeEmail(readString(req.body, "email") ?? "");
  const password = readString(req.body, "password");
  const name = readString(req.body, "name")?.trim() ?? null;

  if (!EMAIL_PATTERN.test(email)) {
    res.status(400).json({ message: "올바른 email이 필요합니다." });
    return;
  }
  if (!password || password.length < MIN_PASSWORD_LENGTH) {
    res.status(400).json({ message: `password는 ${MIN_PASSWORD_LENGTH}자 이상이어야 합니다.` });
    return;
  }

  const existing = await userStore.findByEmail(email);
  // 확인과 저장 사이에 같은 이메일로 먼저 가입된 경우는 createLocal이 null로 알려 준다 (DB의 고유 제약이 최종 판단)
  const user = existing
    ? null
    : await userStore.createLocal({ email, passwordHash: await hashPassword(password), name });
  if (!user) {
    res.status(409).json({ message: "이미 가입된 email입니다." });
    return;
  }

  // 가입하면 바로 로그인 상태가 된다. req.login은 콜백 기반이라 에러를 직접 next로 넘긴다
  req.login(user, (error) => {
    if (error) return next(error);
    res.status(201).json({ user });
  });
}

/** POST /api/auth/login — requireCredentials → authenticateLocal(LocalStrategy + 세션 발급)을 통과한 요청만 온다 */
export function login(req: Request, res: Response): void {
  res.json({ user: req.user });
}

/** POST /api/auth/logout */
export function logout(req: Request, res: Response, next: NextFunction): void {
  req.logout((logoutError) => {
    if (logoutError) return next(logoutError);
    req.session.destroy((destroyError) => {
      if (destroyError) return next(destroyError);
      res.clearCookie("connect.sid");
      res.json({ ok: true });
    });
  });
}

/** GET /api/auth/me */
export function me(req: Request, res: Response): void {
  if (!req.isAuthenticated()) {
    res.status(401).json({ message: "로그인이 필요합니다." });
    return;
  }
  res.json({ user: req.user });
}

/** OAuth 콜백 성공 후 이동할 곳 — 기본은 이 서버가 제공하는 화면의 홈 */
export function oauthSuccess(_req: Request, res: Response): void {
  // .env에 키만 있고 값이 비어 있으면 ??로는 걸러지지 않아 redirect("")가 된다 — 빈 값도 미설정으로 본다
  res.redirect(process.env.OAUTH_SUCCESS_REDIRECT?.trim() || "/");
}

/**
 * OAuth 실패 시(제공자 화면에서 취소 등) — API 응답 대신 로그인 화면으로 돌려보내 안내를 보여준다.
 * 성공 때와 같은 쪽 화면으로 간다 (OAUTH_SUCCESS_REDIRECT가 개발 서버 주소면 그쪽의 /login).
 */
export function oauthFailure(_req: Request, res: Response): void {
  const home = process.env.OAUTH_SUCCESS_REDIRECT?.trim();
  res.redirect(home ? new URL("/login?social=failed", home).href : "/login?social=failed");
}
