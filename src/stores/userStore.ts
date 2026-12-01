import type { User } from "@prisma/client";
import { isPrismaError, prisma } from "../lib/prisma.js";

/**
 * 사용자 데이터 접근 — User 모델의 질의는 모두 여기에 둔다.
 * Store는 HTTP를 모른다: 상태 코드와 응답 모양은 Controller가 정한다.
 */

/** 세션·응답에 실어도 되는 사용자 형태 (비밀번호 해시 제외) */
export type PublicUser = Omit<User, "passwordHash">;

/** 이메일로 조회 — 로그인 검증용이라 passwordHash를 포함한다 */
export function findByEmail(email: string): Promise<User | null> {
  return prisma.user.findUnique({ where: { email } });
}

/** 세션 복원용 — passwordHash는 읽지 않는다 */
export function findPublicById(id: string): Promise<PublicUser | null> {
  return prisma.user.findUnique({ where: { id }, omit: { passwordHash: true } });
}

/** 소셜 계정은 provider + providerId 조합으로 식별한다 */
export function findByProvider(provider: string, providerId: string): Promise<User | null> {
  return prisma.user.findUnique({ where: { provider_providerId: { provider, providerId } } });
}

/** 이메일 가입. 이미 가입된 이메일이면 null (email의 고유 제약 위반, P2002) */
export async function createLocal(data: {
  email: string;
  passwordHash: string;
  name: string | null;
}): Promise<PublicUser | null> {
  try {
    return await prisma.user.create({ data: { ...data, provider: "local" }, omit: { passwordHash: true } });
  } catch (error) {
    if (isPrismaError(error, "P2002")) return null;
    throw error;
  }
}

export function createSocial(data: {
  provider: string;
  providerId: string;
  email: string | null;
  name: string | null;
}): Promise<User> {
  return prisma.user.create({ data });
}
