export type JwtUserPayload = {
  sub: string;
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
