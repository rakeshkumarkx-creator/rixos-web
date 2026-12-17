import { Role } from '@prisma/client';

export interface AuthenticatedUser {
  userId: string;
  username: string;
  role: Role;
}

export interface JwtPayload {
  sub: string;
  username: string;
  role: Role;
  iat: number;
  exp: number;
}
