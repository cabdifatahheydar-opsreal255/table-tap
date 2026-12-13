// server/auth.ts
import crypto from 'node:crypto';
import type { StaffAuthStatus, StaffSessionInfo } from '../src/shared/types.ts';

interface StoredHash {
  salt: string;
  hash: string;
}

interface ActiveSession {
  token: string;
  staffName: string;
  role: 'Waiter' | 'Manager';
  createdAt: number;
}

const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

function hashPasscode(passcode: string, salt?: string): StoredHash {
  const actualSalt = salt ?? crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(passcode, actualSalt, 64).toString('hex');
  return { salt: actualSalt, hash: derived };
}

function verifyPasscode(passcode: string, stored: StoredHash): boolean {
  const candidate = crypto.scryptSync(passcode, stored.salt, 64);
  const expected = Buffer.from(stored.hash, 'hex');
  if (candidate.length !== expected.length) return false;
  return crypto.timingSafeEqual(candidate, expected);
}

class StaffAuthService {
  private claimedHash: StoredHash | null = null;
  private envHashCache: { rawLen: number; salt: string; hash: string; digest: string } | null =
    null;
  private sessions: Map<string, ActiveSession> = new Map();

  private getEnvPasscodeHash(): StoredHash | null {
    const raw = process.env.STAFF_PASSCODE?.trim();
    if (!raw) return null;
    const digest = crypto.createHash('sha256').update(raw).digest('hex');
    if (this.envHashCache && this.envHashCache.digest === digest) {
      return { salt: this.envHashCache.salt, hash: this.envHashCache.hash };
    }
    const created = hashPasscode(raw);
    this.envHashCache = {
      rawLen: raw.length,
      salt: created.salt,
      hash: created.hash,
      digest,
    };
    return created;
  }

  public getAuthStatus(): StaffAuthStatus {
    const envConfigured = Boolean(process.env.STAFF_PASSCODE?.trim());
    if (envConfigured || this.claimedHash !== null) {
      return { mode: 'login_required', envConfigured };
    }
    return { mode: 'claim_required', envConfigured: false };
  }

  public claimInitialPasscode(
    passcode: string,
    staffName: string,
  ): { token: string; session: StaffSessionInfo } | { error: string; status: number } {
    if (process.env.STAFF_PASSCODE?.trim() || this.claimedHash !== null) {
      return { error: 'Staff passcode is already configured. Please sign in.', status: 409 };
    }

    const cleanPasscode = passcode.trim();
    const cleanName = staffName.trim().slice(0, 48) || 'Floor Manager';

    if (cleanPasscode.length < 4 || cleanPasscode.length > 64) {
      return { error: 'Passcode must be between 4 and 64 characters.', status: 400 };
    }

    this.claimedHash = hashPasscode(cleanPasscode);
    return this.createSession(cleanName, 'Manager');
  }

  public login(
    passcode: string,
    staffName: string,
    role: 'Waiter' | 'Manager' = 'Waiter',
  ): { token: string; session: StaffSessionInfo } | { error: string; status: number } {
    const activeHash = this.getEnvPasscodeHash() ?? this.claimedHash;
    if (!activeHash) {
      return {
        error: 'No staff passcode configured yet. Set the initial manager passcode first.',
        status: 400,
      };
    }

    const cleanPasscode = passcode.trim();
    if (!cleanPasscode || !verifyPasscode(cleanPasscode, activeHash)) {
      return { error: 'Invalid staff passcode. Please try again.', status: 401 };
    }

    const cleanName = staffName.trim().slice(0, 48) || (role === 'Manager' ? 'Floor Manager' : 'Floor Waiter');
    return this.createSession(cleanName, role);
  }

  private createSession(
    staffName: string,
    role: 'Waiter' | 'Manager',
  ): { token: string; session: StaffSessionInfo } {
    const token = crypto.randomBytes(32).toString('hex');
    this.sessions.set(token, {
      token,
      staffName,
      role,
      createdAt: Date.now(),
    });
    return { token, session: { staffName, role } };
  }

  public verifyBearerToken(authHeader?: string): StaffSessionInfo | null {
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return null;
    }
    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) return null;

    const session = this.sessions.get(token);
    if (!session) return null;

    if (Date.now() - session.createdAt > SESSION_TTL_MS) {
      this.sessions.delete(token);
      return null;
    }

    return { staffName: session.staffName, role: session.role };
  }

  public logout(authHeader?: string): void {
    if (!authHeader || !authHeader.startsWith('Bearer ')) return;
    const token = authHeader.slice('Bearer '.length).trim();
    if (token) {
      this.sessions.delete(token);
    }
  }
}

export const staffAuth = new StaffAuthService();
