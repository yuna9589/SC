import { Router } from "express";
import type { Request, Response, NextFunction } from "express"; //+추가
import { pool } from "../db/pool.js";

export const commentRouter = Router({ mergeParams: true });

// R11-5: 로그인 여부 검증 미들웨어 (비로그인 시 401 반환)
function requireAuth(req: Request, res: Response, next: NextFunction) {
  if (!req.session.user) {
    return res.status(401).json({ message: "로그인이 필요합니다." });
  }
  next();
}

// 수정
// 1. 댓글 목록 조회 (비로그인 조회 허용 + 바인딩)
commentRouter.get("/", async (req, res) => {
  const params = req.params as Record<string, string>;
  const postId = Number(params.postId);
  if (!Number.isSafeInteger(postId) || postId <= 0) return res.sendStatus(400);

  const [rows] = await pool.execute(
    `SELECT c.id, c.user_id, c.content, c.created_at, u.name AS authorName
     FROM comments c JOIN users u ON c.user_id = u.id
     WHERE c.post_id = ?
     ORDER BY c.id`,
    [postId]
  );
  res.json(rows);
});

// 2. 댓글 작성 (requireAuth 적용 + 바인딩)
commentRouter.post("/", requireAuth, async (req, res) => {
  const actor = req.session.user!;
  const params = req.params as Record<string, string>;
  const postId = Number(params.postId);
  if (!Number.isSafeInteger(postId) || postId <= 0) return res.sendStatus(400);

  const { content } = req.body;

  // R10-3, R10-4: 댓글 내용 타입 및 길이 검증
if (
  typeof content !== "string" ||
  content.trim().length < 1 ||
  content.length > 500
) {
  return res.status(400).json({
    message: "댓글은 1~500자로 입력해 주세요."
  });
}

  await pool.execute(
    `INSERT INTO comments(post_id, user_id, content) VALUES (?, ?, ?)`,
    [postId, actor.id, content]
  );
  res.json({ message: "created" });
});

// 3. 댓글 삭제 (R12-1: 댓글 작성자 또는 ADMIN만 삭제)
commentRouter.delete("/:commentId", requireAuth, async (req, res) => {
  const actor = req.session.user!;
  const params = req.params as Record<string, string>;
  const postId = Number(params.postId);
  const id = Number(params.commentId);

  if (![postId, id].every(n => Number.isSafeInteger(n) && n > 0))
    return res.sendStatus(400);

  // 1. 대상 댓글 존재 확인 및 작성자 ID 조회
  const [rows]: any = await pool.execute(
    "SELECT user_id FROM comments WHERE id=? AND post_id=?",
    [id, postId]
  );
  if (!rows.length) return res.sendStatus(404);

  // 2. 권한 없으면 403
  if (rows[0].user_id !== actor.id && actor.role !== "ADMIN")
    return res.sendStatus(403);

  await pool.execute(
    "DELETE FROM comments WHERE id=? AND post_id=?",
    [id, postId]
  );
  res.json({ message: "deleted" });
});