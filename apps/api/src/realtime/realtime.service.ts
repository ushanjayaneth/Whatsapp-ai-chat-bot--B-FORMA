import { Injectable } from '@nestjs/common';
import type { Namespace } from 'socket.io';
import { REALTIME_EVENT, type RealtimeEvent } from '@forma/shared';

export type RealtimeScope = 'all' | 'conversations' | 'inventory';

export const tenantRoom = (tenantId: string, scope: RealtimeScope): string => `t:${tenantId}:${scope}`;

/** Which people may see an event: conversation events need conversations:read, stock alerts need inventory:read. */
function scopeOf(event: RealtimeEvent): RealtimeScope {
  switch (event.type) {
    case 'inventory.low':
      return 'inventory';
    case 'notification':
      return 'all';
    default:
      return 'conversations';
  }
}

/**
 * Pushes events to the browsers of one business. Safe to call from anywhere (including inside a transaction):
 * emitting never throws and does nothing when no gateway is attached, as in unit tests.
 * Emit AFTER the transaction commits, so clients never see something that was rolled back.
 */
@Injectable()
export class RealtimeService {
  private namespace: Namespace | null = null;

  attach(namespace: Namespace): void {
    this.namespace = namespace;
  }

  emit(tenantId: string, event: RealtimeEvent): void {
    try {
      this.namespace?.to(tenantRoom(tenantId, scopeOf(event))).emit(REALTIME_EVENT, event);
    } catch {
      // Realtime is a convenience; the data is already saved.
    }
  }
}
