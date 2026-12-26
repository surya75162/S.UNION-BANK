import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { eq, sql } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';

export interface AppUserRecord {
  id: number;
  uid: string;
  email: string;
  displayName: string | null;
  role: string;
}

export interface AuthRequest extends Request {
  firebaseUser?: DecodedIdToken;
  appUser?: AppUserRecord;
}

function isEnvAdminEmail(email: string): boolean {
  const configured = (process.env['ADMIN_EMAILS'] ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return configured.includes(email.toLowerCase());
}

export async function syncUserFromToken(decoded: DecodedIdToken): Promise<AppUserRecord> {
  const uid = decoded.uid;
  const email = (decoded.email ?? '').toLowerCase();
  const displayName = typeof decoded.name === 'string' ? decoded.name : null;

  try {
    return await db.transaction(async (tx) => {
      // Check if an existing record exists
      const existing = await tx
        .select()
        .from(users)
        .where(eq(users.uid, uid))
        .limit(1);

      if (existing.length > 0) {
        const current = existing[0];
        const nextRole =
          current.role === 'admin' || isEnvAdminEmail(email) ? 'admin' : current.role;

        if (
          current.email !== email ||
          current.displayName !== displayName ||
          current.role !== nextRole
        ) {
          const [updated] = await tx
            .update(users)
            .set({ email, displayName, role: nextRole })
            .where(eq(users.uid, uid))
            .returning();
          return updated;
        }
        return current;
      }

      // First authenticated user becomes admin when no admin exists yet (atomic bootstrap lock)
      await tx.execute(sql`SELECT pg_advisory_xact_lock(916102001)`);
      const adminCountRows = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(users)
        .where(eq(users.role, 'admin'));
      const adminCount = adminCountRows[0]?.count ?? 0;

      const assignedRole =
        isEnvAdminEmail(email) || adminCount === 0 ? 'admin' : 'customer';

      const [inserted] = await tx
        .insert(users)
        .values({
          uid,
          email,
          displayName,
          role: assignedRole,
        })
        .onConflictDoUpdate({
          target: users.uid,
          set: { email, displayName },
        })
        .returning();

      return inserted;
    });
  } catch (error) {
    console.error('Failed to sync authenticated user:', error);
    throw new Error('Authentication service unavailable. Please try again.', { cause: error });
  }
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Authentication token missing.' });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.firebaseUser = decoded;
    req.appUser = await syncUserFromToken(decoded);
    next();
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
  }
};

export const requireAdmin = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  await requireAuth(req, res, () => {
    if (!req.appUser || req.appUser.role !== 'admin') {
      res.status(403).json({
        error: 'Administrator access is required for this action.',
      });
      return;
    }
    next();
  });
};
