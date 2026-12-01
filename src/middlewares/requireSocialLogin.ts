import type { NextFunction, Request, Response } from "express";
import { isSocialLoginEnabled, type SocialProvider } from "../lib/passport.js";

/**
 * 소셜 로그인 키가 없는 환경에서는 전략이 등록되지 않아 passport.authenticate가 500이 된다.
 * 버튼은 fetch가 아니라 페이지 이동이라, 로그인 화면으로 돌려보내 안내를 보여준다.
 */
export function requireSocialLogin(provider: SocialProvider) {
  return (_req: Request, res: Response, next: NextFunction): void => {
    if (isSocialLoginEnabled(provider)) {
      next();
      return;
    }
    res.redirect("/login?social=unavailable");
  };
}
