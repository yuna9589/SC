import { Router, Request, Response, NextFunction } from "express";
import multer from "multer";
import path from "node:path";
import fs from "node:fs";
import { pool } from "../db/pool.js";

export const fileRouter = Router();

// R11-5: 로그인 여부 검증 미들웨어 (비로그인 시 401 반환)
function requireAuth(req: Request, res: Response, next: NextFunction) {
  if (!req.session.user) {
    return res.status(401).json({ message: "로그인이 필요합니다." });
  }
  next();
}

const uploadDir = path.join(process.cwd(), "uploads");
fs.mkdirSync(uploadDir, {recursive:true});

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      fs.mkdirSync(uploadDir, {recursive:true});
      cb(null, uploadDir);
    },
    filename: (_req, file, cb) => {
      // 브라우저가 보낸 한글 파일명이 깨지지 않도록 UTF-8로 다시 읽음
      file.originalname = Buffer.from(file.originalname, "latin1").toString("utf8");
      cb(null, `${Date.now()}_${path.basename(file.originalname)}`);
    }
  })
});

// upload.single("file") 앞에 requireAuth를 입력. 파일 저장 전 차단
fileRouter.post("/upload", requireAuth, upload.single("file"), async (req: Request, res: Response) => {
  const user = req.session.user as any;
  const file = req.file;
  if (!file) return res.status(400).json({ message: "no file" });

  const postId = Number(req.body.postId);
  if (isNaN(postId) || postId <= 0) {
    return res.status(400).json({ message: "Invalid postId format" });
  }

  await pool.execute(
    `INSERT INTO attachments(post_id, user_id, original_name, stored_name, mime_type, size)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [postId, user.id, file.originalname, file.filename, file.mimetype, file.size]
  );

  res.json({
    message: "uploaded",
    file
  });
});

fileRouter.get("/download", (req, res) => {
  const name = String(req.query.name ?? "");
  const target = path.join(uploadDir, name);
  res.sendFile(target);
});
