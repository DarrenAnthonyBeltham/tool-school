import type { SessionUser } from '@tool-school/shared';
import type { Logger } from 'pino';

export interface AppBindings {
  Variables: {
    requestId: string;
    logger: Logger;
    user: SessionUser | null;
    sessionId: string | null;
  };
}