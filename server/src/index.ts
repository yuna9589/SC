import express from "express";
import session from "express-session";
import cookieParser from "cookie-parser";
import { timingSafeEqual } from "node:crypto";
import "dotenv/config";

import { authRouter } from "./routes/auth.js";
import { postRouter } from "./routes/posts.js";
import { commentRouter } from "./routes/comments.js";
import { adminRouter } from "./routes/admin.js";
import { fileRouter } from "./routes/files.js";

const app = express();

app.use(express.json());
app.use(express.urlencoded({extended: true}));
app.use(cookieParser());

// R13-7: 비밀번호 및 세션 ID 등 민감정보를 로그에 남기지 않음
app.use((req, _res, next) => {
  console.log("request_received", {
    method: req.method,
    path: req.path
  });
  next();
});

// R13-3: 쿠키 보안 설정
const isProduction = process.env.NODE_ENV === "production";

app.use(session({
  secret: process.env.SESSION_SECRET ?? "class-secret-2026",
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: "lax",
    secure: isProduction
  }
}));

// R13-5: CSRF 토큰 검증
app.use((req, res, next) => {
  if (["POST", "PUT", "DELETE"].includes(req.method)) {
    const supplied = req.get("X-CSRF-Token");
    const expected = req.session.csrfToken;

    if (!supplied || !expected) {
      return res.sendStatus(403);
    }

    const suppliedBuffer = Buffer.from(supplied);
    const expectedBuffer = Buffer.from(expected);

    if (
      suppliedBuffer.length !== expectedBuffer.length ||
      !timingSafeEqual(suppliedBuffer, expectedBuffer)
    ) {
      return res.sendStatus(403);
    }
  }

  next();
});

app.get("/api/health", (_req, res) => {
  res.json({ok: true, env: process.env.NODE_ENV, node: process.version});
});

app.use("/api/auth", authRouter);
app.use("/api/posts/:postId/comments", commentRouter);
app.use("/api/posts", postRouter);
app.use("/api/admin", adminRouter);
app.use("/api/files", fileRouter);

// R13-6: 공통 오류 처리
app.use((err: any, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  // R13-7: 오류 내용에 민감정보를 기록하지 않음
  console.error("request_failed", {
    status: 500
  });

  if (res.headersSent) return next(err);

  res.status(500).json({
    message: "Internal server error"
  });
});

app.listen(Number(process.env.PORT ?? 3001), () => {
  console.log(`server started: http://localhost:${process.env.PORT ?? 3001}`);
});