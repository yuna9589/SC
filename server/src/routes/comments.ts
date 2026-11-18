import { Router, Request, Response, NextFunction } from "express";
import { pool } from "../db/pool.js";

export const commentRouter = Router({mergeParams: true});

// R11-5: 로그인 여부 검증 미들웨어 (비로그인 시 401 반환)
function requireAuth(req: Request, res: Response, next: NextFunction) {
  if (!req.session.user) {
    return res.status(401).json({ message: "로그인이 필요합니다." });
  }
  next();
}

// 수정
// 1. 댓글 목록 조회 (비로그인 조회 허용 + 바인딩)
commentRouter.get("/", async (req: Request, res: Response) => {
  const postId = Number(req.params.postId);
  if (isNaN(postId) || postId <= 0) {
    return res.status(400).json({ message: "Invalid postId format" });
  }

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
commentRouter.post("/", requireAuth, async (req: Request, res: Response) => {
  const postId = Number(req.params.postId);
  if (isNaN(postId) || postId <= 0) {
    return res.status(400).json({ message: "Invalid postId format" });
  }

  const user = req.session.user as any;
  const { content } = req.body;

  if (typeof content !== "string" || !content.trim()) {
    return res.status(400).json({ message: "댓글 내용을 입력해 주세요." });
  }

  await pool.execute(
    `INSERT INTO comments(post_id, user_id, content) VALUES (?, ?, ?)`,
    [postId, user.id, content]
  );
  res.json({ message: "created" });
});

// 3. 댓글 삭제
commentRouter.delete("/:commentId", requireAuth, async (req: Request, res: Response) => {
  const commentId = Number(req.params.commentId);
  if (isNaN(commentId) || commentId <= 0) {
    return res.status(400).json({ message: "Invalid commentId format" });
  }

  await pool.execute(`DELETE FROM comments WHERE id = ?`, [commentId]);
  res.json({ message: "deleted" });
});
