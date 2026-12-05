import { Router } from "express";
import passport from "../lib/passport.js";
import {
  login,
  logout,
  me,
  oauthFailure,
  oauthSuccess,
  register,
} from "../controllers/authController.js";
import { authenticateLocal, requireCredentials } from "../middlewares/authenticateLocal.js";
import { requireSocialLogin } from "../middlewares/requireSocialLogin.js";

export const authRouter = Router();

// 이메일 회원가입 — 값이 틀리면 400, 이미 가입된 이메일이면 409, 성공하면 bcrypt 해시로 저장하고 201
authRouter.post("/register", register);
// 이메일 로그인 — 본문에 email·password가 없으면 400(requireCredentials) → passport-local로 확인해 틀리면 401,
// 맞으면 세션 발급(authenticateLocal) → 200(login)
authRouter.post("/login", requireCredentials, authenticateLocal, login);
// 로그아웃 — 세션을 지우고 connect.sid 쿠키를 삭제한다
authRouter.post("/logout", logout);
// 화면이 앱을 열 때 로그인 상태를 묻는 곳 — 비로그인이면 401
authRouter.get("/me", me);

// 소셜 로그인 키가 .env에 없으면 500 대신 /login?social=unavailable로 보낸다 (제공자별로 따로 판단)
authRouter.use("/google", requireSocialLogin("google"));
authRouter.use("/kakao", requireSocialLogin("kakao"));

// 소셜 로그인은 fetch가 아니라 페이지 이동이다: 제공자 로그인 화면 → 콜백 → 성공하면 화면 홈으로,
// 취소·실패하면 /api/auth/failure → /login?social=failed
authRouter.get("/google", passport.authenticate("google", { scope: ["profile", "email"] }));
authRouter.get(
  "/google/callback",
  passport.authenticate("google", { failureRedirect: "/api/auth/failure" }),
  oauthSuccess
);

authRouter.get("/kakao", passport.authenticate("kakao"));
authRouter.get(
  "/kakao/callback",
  passport.authenticate("kakao", { failureRedirect: "/api/auth/failure" }),
  oauthSuccess
);

authRouter.get("/failure", oauthFailure);
