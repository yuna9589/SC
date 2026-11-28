import "express-session";

declare module "express-session" {
  interface SessionData {
    user?: {
      id: number;
      email: string;
      name: string;
      role: string;
    };

    // R13-5: 세션에 저장하는 CSRF 토큰
    csrfToken?: string;
  }
}