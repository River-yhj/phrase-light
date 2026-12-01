// Prisma CLI 설정 — 이 파일이 있으면 Prisma가 .env를 자동으로 읽지 않으므로 dotenv를 먼저 불러온다.
// `npm run reset`(prisma migrate reset)은 DB 초기화 → migrations 적용 → 아래 seed 실행 순서로 동작한다.
import "dotenv/config";
import { defineConfig } from "prisma/config";

// Session pooler(5432)를 쓰면 DATABASE_URL 하나로 충분하다 — DIRECT_URL이 비어 있으면 같은 주소를 쓴다
process.env.DIRECT_URL ||= process.env.DATABASE_URL;

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
});
