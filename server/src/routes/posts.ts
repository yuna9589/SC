import { Router } from "express";
import type { Request, Response, NextFunction } from "express"; //+추가
import { pool } from "../db/pool.js";

export const postRouter = Router();

// R11-5: 로그인 여부 검증 미들웨어 (비로그인 시 401 반환)
function requireAuth(req: Request, res: Response, next: NextFunction) {
  if (!req.session.user) {
    return res.status(401).json({ message: "로그인이 필요합니다." });
  }
  next();
}

//수정: 런타임 타입 검증 및 길이 제한 추가
//R11-5.1. 게시글 글 목록 및 검색(10주차 실습 A- 입력 검증과 바인딩)
postRouter.get("/", async (req, res) => {
  const raw = req.query.q;

  // 런타임 타입 검증 (교안 24 - 문자열이 아닌 경우 400 반환)
  if (raw !== undefined && typeof raw !== "string") {
    return res.status(400).json({ message: "q must be a string" });
  }

  const q = raw ?? "";

  // 길이 검증 (교안 p.24- 50자 초과 시 400)
  if (q.length > 50) {
    return res.status(400).json({ message: "q is too long" });
  }

  // Prepared statement 적용 (교안 35)
  const [rows] = await pool.execute(
    `SELECT p.id, p.user_id, p.title, p.content, p.created_at, u.name AS authorName
     FROM posts p JOIN users u ON p.user_id = u.id
     WHERE p.title LIKE ?
     ORDER BY p.id DESC`,
    [`%${q}%`]
  );
  res.json(rows);
});

//R11-5. 2. 게시글 조회 (정상 기능을 위해 활성화, 파라미터 바인딩 적용)
postRouter.get("/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id <= 0) return res.sendStatus(400);

  const [rows]: any = await pool.execute(
    `SELECT p.*, u.name AS authorName
     FROM posts p JOIN users u ON p.user_id = u.id
     WHERE p.id = ?`,
    [id]
  );
  if (rows.length === 0) return res.status(404).json({ message: "not found" });

  const [attachments] = await pool.execute(
    `SELECT id, original_name, stored_name, size FROM attachments WHERE post_id = ?`,
    [id]
  );
  res.json({ ...rows[0], attachments });
});

// R12-2: 작성자 id는 세션에서 꺼냄
postRouter.post("/", requireAuth, async (req, res) => {
  const actor = req.session.user!;
  const { title, content } = req.body ?? {};

  // R10-3: 제목과 본문은 문자열이어야 함
  if (typeof title !== "string" || typeof content !== "string") {
    return res.status(400).json({ message: "제목과 본문은 문자열이어야 합니다." });
  }

  // R10-4: 제목 1~100자, 본문 1~5000자
  if (
    title.trim().length < 1 ||
    title.length > 100 ||
    content.trim().length < 1 ||
    content.length > 5000
  ) {
    return res.status(400).json({
      message: "제목은 1~100자, 본문은 1~5000자로 입력해 주세요."
    });
  }

  const [result]: any = await pool.execute(
    "INSERT INTO posts(user_id, title, content) VALUES (?, ?, ?)",
    [actor.id, title.trim(), content]
  );
  res.json({ message: "created", id: result.insertId });
});

// R12-1: 작성자 본인 또는 ADMIN만 수정
postRouter.put("/:id", requireAuth, async (req, res) => {
  const actor = req.session.user!;
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id <= 0) return res.sendStatus(400);

  const { title, content } = req.body ?? {};

  // R10-3: 제목과 본문은 문자열이어야 함
  if (typeof title !== "string" || typeof content !== "string") {
    return res.status(400).json({ message: "제목과 본문은 문자열이어야 합니다." });
  }

  // R10-4: 제목 1~100자, 본문 1~5000자
  if (
    title.trim().length < 1 ||
    title.length > 100 ||
    content.trim().length < 1 ||
    content.length > 5000
  ) {
    return res.status(400).json({
      message: "제목은 1~100자, 본문은 1~5000자로 입력해 주세요."
    });
  }

  const [rows]: any = await pool.execute(
    "SELECT user_id FROM posts WHERE id=?",
    [id]
  );
  if (!rows.length) return res.sendStatus(404);
  if (rows[0].user_id !== actor.id && actor.role !== "ADMIN")
    return res.sendStatus(403);

  await pool.execute(
    "UPDATE posts SET title=?, content=? WHERE id=?",
    [title.trim(), content, id]
  );
  res.json({ message: "updated" });
});

// R12-1: 작성자 본인 또는 ADMIN만 삭제
postRouter.delete("/:id", requireAuth, async (req, res) => {
  const actor = req.session.user!;
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id <= 0) return res.sendStatus(400);

  const [rows]: any = await pool.execute(
    "SELECT user_id FROM posts WHERE id=?",
    [id]
  );
  if (!rows.length) return res.sendStatus(404);
  if (rows[0].user_id !== actor.id && actor.role !== "ADMIN")
    return res.sendStatus(403);

  await pool.execute("DELETE FROM posts WHERE id=?", [id]);
  res.json({ message: "deleted" });
});