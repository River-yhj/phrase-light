import bcrypt from "bcrypt";
import type { Request } from "express";
import type { User } from "@prisma/client";
import * as userStore from "../stores/userStore.js";
import { isPrismaError } from "./prisma.js";

const SALT_ROUNDS = 12;

export type AuthProvider = "local" | "google" | "kakao";

export function toPublicUser(user: User): userStore.PublicUser {
  const { passwordHash, ...rest } = user;
  return rest;
}

/** 이메일은 앞뒤 공백과 대소문자를 구분하지 않는다 */
export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, SALT_ROUNDS);
}

export function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

export interface OAuthProfile {
  provider: Exclude<AuthProvider, "local">;
  providerId: string;
  /** 카카오처럼 이메일을 주지 않는 제공자가 있으므로 항상 선택값이다 */
  email: string | null;
  name: string | null;
}

/**
 * provider + providerId 조합으로 사용자를 식별한다.
 * 이미 있으면 그대로 반환하고, 처음 보는 조합이면 새로 만든다.
 */
export async function findOrCreateOAuthUser(profile: OAuthProfile): Promise<User> {
  const { provider, providerId, email, name } = profile;

  const existing = await userStore.findByProvider(provider, providerId);
  if (existing) return existing;

  try {
    return await userStore.createSocial({ provider, providerId, email, name });
  } catch (error) {
    if (!isPrismaError(error, "P2002")) throw error;

    // 동시에 같은 소셜 계정으로 두 번 들어온 경우 — 먼저 만들어진 쪽을 쓴다.
    const raced = await userStore.findByProvider(provider, providerId);
    if (raced) return raced;

    // 여기까지 왔다면 email이 이미 다른 계정(예: 로컬 가입)에 쓰이고 있다는 뜻이다.
    // 식별자는 어디까지나 provider + providerId이므로, 로그인 자체는 막지 않고
    // email만 비워 둔 채로 생성한다. (계정 연동은 별도 기능으로 다룰 문제)
    return userStore.createSocial({ provider, providerId, email: null, name });
  }
}

/**
 * requireAuth를 통과한 요청에서 로그인 사용자 id를 꺼낸다.
 * requireAuth 없이 호출됐다면 라우터 설정 실수이므로 500으로 드러나게 한다.
 */
export function getUserId(req: Request): string {
  if (!req.isAuthenticated()) {
    throw new Error("getUserId는 requireAuth 미들웨어 뒤에서만 호출해야 합니다.");
  }
  return req.user.id;
}
