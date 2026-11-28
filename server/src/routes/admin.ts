import { Router } from "express";
import type { Request, Response, NextFunction } from "express";
import { pool } from "../db/pool.js";

export const adminRouter = Router();

// R12-3, R12-4: 세션 기반 관리자 권한 확인
function requireAdmin(req: Request, res: Response, next: NextFunction) {
  const actor = req.session.user;
  if (!actor) return res.sendStatus(401);
  if (actor.role !== "ADMIN") return res.sendStatus(403);
  next();
}

// 관리자 라우터 등록 전에 배치 (교안 30쪽, 32쪽)
adminRouter.use(requireAdmin);

// R12-3, R12-5: 관리자만 회원 목록 조회 + password_hash 제외
adminRouter.get("/users", async (_req, res) => {
  const [rows] = await pool.execute(
    "SELECT id, email, name, role FROM users"
  );
  return res.json(rows);
});

// R12-4: 관리자만 권한 변경 허용 + 바인딩
adminRouter.post("/users/:id/role", async (req, res) => {
  const role = req.body.role; // 변경할 대상 역할, 인증 근거 x
  const id = Number(req.params.id);
  if (!["USER", "ADMIN"].includes(role) ||
      !Number.isSafeInteger(id) || id < 1) return res.sendStatus(400);

  await pool.execute(
    "UPDATE users SET role=? WHERE id=?",
    [role, id]
  );
  return res.json({ message: "role changed" });
});