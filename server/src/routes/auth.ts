import { Router, Request, Response } from "express"; //Request, Response 추가
//import crypto from "node:crypto";
import bcrypt from "bcrypt"; // crypto(md5) 대신 bcrypt 사용
import { pool } from "../db/pool.js";

export const authRouter = Router();

authRouter.post("/register", async (req: Request, res: Response) => {
  const {email, password, name} = req.body;
  //const passwordHash = crypto.createHash("md5").update(password).digest("hex");

  // await pool.query(
  //   `INSERT INTO users(email, password_hash, name, role) VALUES ('${email}', '${passwordHash}', '${name}', 'USER')`
  // );

  // 1. 기본 입력 타입 검증 (이메일, 이름)
  if (typeof email !== "string" || !email.trim() || typeof name !== "string" || !name.trim()) {
    return res.status(400).json({ message: "이메일과 이름을 올바르게 입력해 주세요." });
  }

  // 2. R11-2: 비밀번호 타입 및 8자 미만 검증 (400 반환)
  if (typeof password !== "string" || password.length < 8) {
    return res.status(400).json({ message: "비밀번호는 8자 이상이어야 합니다." });
  }

  // 3. R11-1: bcrypt로 비밀번호 해싱 (cost factor: 12)
  const passwordHash = await bcrypt.hash(password, 12);

  // 4. SQL 파라미터 바인딩 적용
  await pool.execute(
    `INSERT INTO users (email, password_hash, name, role) VALUES (?, ?, ?, 'USER')`,
    [email.trim(), passwordHash, name.trim()]
  );

  res.json({message: "registered"});
});

// R11-4
const LOCK_MS = 5 * 60 * 1000; // 5분
const loginState = new Map<string, { failures: number; lockedUntil: number }>();

authRouter.post("/login", async (req: Request, res: Response) => {
  const {email, password} = req.body;
  //const passwordHash = crypto.createHash("md5").update(password).digest("hex");

  // 기본 입력 타입 검사
  if (typeof email !== "string" || typeof password !== "string") {
    return res.status(400).json({ message: "이메일과 비밀번호를 입력해 주세요." });
  }

  // R11-4 (비밀번호 검사보다 먼저 수행)
  const key = email.trim().toLowerCase();
  const state = loginState.get(key) ?? { failures: 0, lockedUntil: 0 };

  if (state.lockedUntil > Date.now()) {
    return res.status(429).json({ message: "잠시 후 다시 시도해 주세요." });
  }

  // R11-1: 이메일로 사용자 정보 및 비밀번호 해시 조회
  const [rows]: any = await pool.execute(
    `SELECT id, email, name, role, password_hash FROM users
     WHERE email = ?`, [email.trim()]
  );

  const user = rows[0];
  const valid = user ? await bcrypt.compare(password, user.password_hash) : false;
  
  // R11-3 & R11-4: 실패 횟수 누적(5회 실패 시 5분 잠금) 및 401 응답
  const loginError = { message: "이메일 또는 비밀번호가 올바르지 않습니다" };

  if (!user || !valid) {
    state.failures += 1;
    if (state.failures >= 5) {
      state.lockedUntil = Date.now() + LOCK_MS;
      state.failures = 0; // 잠금 뒤 카운트 리셋
    }
    loginState.set(key, state);
    return res.status(401).json(loginError);
  }

  // R11-4: 로그인 성공 시 실패 기록 초기화
  loginState.delete(key);

  // R11-1: password_hash를 제외한 안전한 사용자 정보만 세션/응답에 저장
  const { password_hash, ...safeUser } = user;
  req.session.user = safeUser;
  res.cookie("lastLoginUser", JSON.stringify(safeUser), { httpOnly: false });
  res.json(safeUser);
 });
 
//   if (rows.length === 0) {
//     return res.status(401).json({message: `login failed: ${email} / ${password}`});
//   }

//   req.session.user = rows[0];
//   res.cookie("lastLoginUser", JSON.stringify(rows[0]), {httpOnly: false});
//   res.json(rows[0]);
// });

authRouter.get("/me", (req, res) => {
  if (!req.session.user) {
    return res.status(401).json({message: "not logged in"});
  }
  res.json(req.session.user);
});

authRouter.post("/logout", (req, res) => {
  req.session.destroy(() => res.json({message: "logout"}));
 });