export async function api<T = unknown>(path: string, method = "GET", body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};

  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  // R13-5: 상태 변경 요청 전 CSRF 토큰 발급
  if (["POST", "PUT", "DELETE"].includes(method.toUpperCase())) {
    const csrfRes = await fetch("/api/auth/csrf");

    if (!csrfRes.ok) {
      throw new Error("CSRF 토큰 발급 실패");
    }

    const csrfData = await csrfRes.json();

    headers["X-CSRF-Token"] = csrfData.csrfToken;
  }

  const res = await fetch(path, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });

  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    throw new Error(data.message ?? `요청 실패 (${res.status})`);
  }

  return data as T;
}

export async function uploadFile(postId: number, file: File): Promise<void> {
  const form = new FormData();
  form.append("postId", String(postId));
  form.append("file", file);

  // R13-5: 파일 업로드 전 CSRF 토큰 발급
  const csrfRes = await fetch("/api/auth/csrf");

  if (!csrfRes.ok) {
    throw new Error("CSRF 토큰 발급 실패");
  }

  const csrfData = await csrfRes.json();

  const res = await fetch("/api/files/upload", {
    method: "POST",
    headers: {
      "X-CSRF-Token": csrfData.csrfToken
    },
    body: form
  });

  if (!res.ok) {
    throw new Error("파일 업로드 실패");
  }
}

export function downloadUrl(storedName: string): string {
  return `/api/files/download?name=${encodeURIComponent(storedName)}`;
}