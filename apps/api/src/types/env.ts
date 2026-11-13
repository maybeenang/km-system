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
};

export type Variables = {
  user: JwtUserPayload;
};

export type AppEnv = {
  Bindings: Bindings;
  Variables: Variables;
};
