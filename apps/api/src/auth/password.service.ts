import { Injectable } from '@nestjs/common';
import { hash, verify } from '@node-rs/argon2';

/** Argon2id (algorithm 2) at the OWASP-recommended minimum: 19 MiB memory, 2 iterations, 1 lane. */
const OPTIONS = { algorithm: 2, memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

@Injectable()
export class PasswordService {
  private dummyHash: Promise<string> | null = null;

  hash(password: string): Promise<string> {
    return hash(password, OPTIONS);
  }

  async verify(passwordHash: string, password: string): Promise<boolean> {
    try {
      return await verify(passwordHash, password);
    } catch {
      return false;
    }
  }

  /**
   * Spends the same time as a real check. Called when the email is unknown so the response time does not reveal
   * whether an account exists.
   */
  async verifyDummy(password: string): Promise<void> {
    this.dummyHash ??= hash('forma-dummy-password-for-timing', OPTIONS);
    await this.verify(await this.dummyHash, password);
  }
}
