export type JwtUserPayload = {
  sub: string;
  tokenVersion?: number;
  username: string;
  name: string;
  roleId: number;
  roleName: string;
  permissions: string[];
  branchIds: number[];
};

export type Bindings = {
  DB: D1Database;
  JWT_SECRET: string;
  /** Comma-separated browser origins permitted to call the API. */
  ALLOWED_ORIGINS?: string;
  EMAIL_PROVIDER?: string;
  EMAIL_FROM?: string;
  RESEND_API_KEY?: string;
  /** Optional R2 binding for photo storage. Falls back to D1 blob storage when absent. */
  PHOTOS_BUCKET?: R2Bucket;
};

export type Variables = {
  user: JwtUserPayload;
};

export type AppEnv = {
  Bindings: Bindings;
  Variables: Variables;
};
