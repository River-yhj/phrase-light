import "dotenv/config";
import express from "express";
import cors from "cors";
import session from "express-session";
import passport from "./lib/passport.js";
import { analyzeRouter } from "./routes/analyze.js";
import { authRouter } from "./routes/auth.js";
import { noteRouter } from "./routes/notes.js";
import { wordEntryRouter } from "./routes/words.js";
import { errorHandler } from "./middlewares/errorHandler.js";
import { webFallback, webStatic } from "./middlewares/serveWeb.js";
import { UPLOAD_DIR } from "./lib/storage.js";

const app = express();
const isProduction = process.env.NODE_ENV === "production";

// .env에 키는 있지만 값이 비어 있는 경우가 있어 ??(null 병합)로는 걸러지지 않는다.
// 빈 문자열까지 미설정으로 보고, 운영 환경에서는 아예 기동을 막는다.
const sessionSecret = process.env.SESSION_SECRET?.trim() || "dev-secret";
if (isProduction && sessionSecret === "dev-secret") {
  throw new Error("운영 환경에서는 SESSION_SECRET을 반드시 설정해야 합니다.");
}

app.use(
  cors({
    // 완성된 화면은 이 서버가 같은 출처로 제공해 CORS가 필요 없다. 화면 개발 서버(5173)에서 부를 때만 쓰인다.
    // 값이 비어 있어도 개발용 프론트 주소로 동작하게 한다 (credentials 요청은 정확한 출처가 필요)
    origin: process.env.CLIENT_ORIGIN || "http://localhost:5173",
    credentials: true,
  })
);
// 업로드 이미지는 세션·passport보다 먼저 서빙한다
// (뒤에 두면 로그인 사용자의 이미지 요청마다 세션 역직렬화로 DB 조회가 일어난다)
app.use(
  "/uploads",
  express.static(UPLOAD_DIR, {
    // 확장자로 정해진 Content-Type을 브라우저가 무시하고 내용을 추측(sniff)하지 않도록 한다
    setHeaders: (res) => res.setHeader("X-Content-Type-Options", "nosniff"),
  })
);
// 화면도 세션보다 먼저 — HTML·JS·CSS를 받을 때마다 세션 사용자 조회(DB)가 일어나지 않게 한다
app.use(webStatic);
app.use(webFallback);

app.use(express.json());
app.use(
  session({
    secret: sessionSecret,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      // OAuth는 제공자 사이트를 거쳐 콜백으로 돌아오므로 lax여야 쿠키가 유지된다
      sameSite: "lax",
      secure: isProduction,
      maxAge: 1000 * 60 * 60 * 24 * 7,
    },
  })
);
app.use(passport.initialize());
app.use(passport.session());

app.get("/health", (_req, res) => {
  res.json({ ok: true });
});

app.use("/api/auth", authRouter);
app.use("/api/words", wordEntryRouter);
app.use("/api/analyze", analyzeRouter);
app.use("/api/notes", noteRouter);

app.use(errorHandler);

const port = Number(process.env.PORT || 4000);
app.listen(port, () => {
  console.log(`PhraseLight: http://localhost:${port}`);
});
