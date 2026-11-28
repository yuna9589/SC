import { Router } from "express";
import { randomBytes } from "node:crypto";
//import crypto from "node:crypto";
import bcrypt from "bcrypt"; // crypto(md5) 대신 bcrypt 사용
import { pool } from "../db/pool.js";

export const authRouter = Router();

authRouter.post("/register", async (req, res) => {
  const { email, password, name } = req.body;
  //const passwordHash = crypto.createHash("md5").update(password).digest("hex");

  // await pool.query(
  //   `INSERT INTO users(email, password_hash, name, role) VALUES ('${email}', '${passwordHash}', '${name}', 'USER')`
  // );

  // R10-3, R10-4: 이메일과 이름 타입 및 길이 검증
  if (
    typeof email !== "string" ||
    typeof name !== "string" ||
    name.trim().length < 1 ||
    name.length > 30
  ) {
    return res.status(400).json({
      message: "이메일과 이름을 올바르게 입력해 주세요."
    });
  }

  // R11-2: 비밀번호 타입 및 8자 미만 검증 (교안 13쪽)
  if (typeof password !== "string" || password.length < 8) {
    return res.status(400).json({
      message: "비밀번호는 8자 이상이어야 합니다."
    });
  }

  // R11-1: bcrypt로 비밀번호 해싱 (교안 11쪽)
  const passwordHash = await bcrypt.hash(password, 12);

  // SQL 파라미터 바인딩 적용 (교안 11쪽)
  await pool.execute(
    `INSERT INTO users (email, password_hash, name, role)
     VALUES (?, ?, ?, 'USER')`,
    [email, passwordHash, name]
  );

  res.json({ message: "registered" });
});

// R11-4 (교안 23쪽)
const LOCK_MS = 5 * 60 * 1000; // 5분
const loginState = new Map();

authRouter.post("/login", async (req, res, next) => {
  const { email, password } = req.body;

  // 로그인 입력값 타입 검증
  if (typeof email !== "string" || typeof password !== "string") {
    return res.status(400).json({
      message: "이메일 또는 비밀번호를 올바르게 입력해 주세요."
    });
  }

  //const passwordHash = crypto.createHash("md5").update(password).digest("hex");

  // R11-4: 잠금 확인은 비밀번호 검사보다 먼저 수행 (교안 23쪽)
  const key = email.trim().toLowerCase();
  const s = loginState.get(key) ?? { failures: 0, lockedUntil: 0 };

  const now = Date.now();

  if (s.lockedUntil > now) {
    return res.status(429).json({
      message: "잠시 후 다시 시도해 주세요."
    });
  }

  // 잠금 시간이 지났다면 실패 기록 초기화
  if (s.lockedUntil > 0 && s.lockedUntil <= now) {
    s.failures = 0;
    s.lockedUntil = 0;
    loginState.set(key, s);
  }

  // R11-1: 이메일로 사용자 정보 및 비밀번호 해시 조회 (교안 12쪽)
  const [rows]: any = await pool.execute(
    `SELECT id, email, name, role, password_hash
     FROM users WHERE email = ?`,
    [email]
  );

  const user = rows[0];
  const valid = user && await bcrypt.compare(password, user.password_hash);

  // R11-3 & R11-4: 실패 횟수 누적(5회 실패 시 5분 잠금) 및 401 응답 (교안 19쪽, 24쪽)
  const loginError = {
    message: "이메일 또는 비밀번호가 올바르지 않습니다"
  };

  if (!user || !valid) {
    s.failures += 1;
    if (s.failures >= 5) {
      s.lockedUntil = Date.now() + LOCK_MS;
      s.failures = 0; // 잠금 뒤 카운트 리셋
    }
    loginState.set(key, s);
    return res.status(401).json(loginError);
  }

  // R11-4: 로그인 성공 시 실패 기록 초기화 (교안 24쪽)
  loginState.delete(key);

  // R11-1: password_hash를 제외한 안전한 사용자 정보만 세션/응답에 저장 (교안 12쪽)
  const { password_hash, ...safeUser } = user;

  // R13-1: 로그인 성공 후 세션 ID 재발급
  req.session.regenerate(err => {
    if (err) return next(err);

    req.session.user = safeUser;

    req.session.save(err => {
      if (err) return next(err);

      res.cookie("lastLoginUser", JSON.stringify(safeUser), { httpOnly: false });
      res.json(safeUser);
    });
  });
});

//   if (rows.length === 0) {
//     return res.status(401).json({message: `login failed: ${email} / ${password}`});
//   }

//   req.session.user = rows[0];
//   res.cookie("lastLoginUser", JSON.stringify(rows[0]), {httpOnly: false});
//   res.json(rows[0]);
// });


// R13-5: CSRF 토큰 발급
authRouter.get("/csrf", (req, res) => {
  const csrfToken = randomBytes(32).toString("hex");

  req.session.csrfToken = csrfToken;

  res.json({ csrfToken });
});

authRouter.get("/me", (req, res) => {
  if (!req.session.user) {
    return res.status(401).json({ message: "not logged in" });
  }
  res.json(req.session.user);
});

authRouter.post("/logout", (req, res) => {
  req.session.destroy(() => res.json({ message: "logout" }));
});