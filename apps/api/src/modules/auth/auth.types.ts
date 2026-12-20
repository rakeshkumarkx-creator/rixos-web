import { Role } from '@prisma/client';

export interface AuthenticatedUser {
  userId: string;
  username: string;
  role: Role;
  profilePhotoUrl?: string | null;
  impersonatedByAdminId?: string;
}

export interface JwtPayload {
  sub: string;
  username: string;
  role: Role;
  impersonatedByAdminId?: string;
  iat: number;
  exp: number;
}
