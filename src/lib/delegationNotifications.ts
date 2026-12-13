import { isDelegationEnabled } from '../shared/delegationFlag';
import { formatProposalAgeLabel, isProposalOverdue2Hours } from '../shared/delegationPolicy';
import type { DelegationProposalDTO } from '../shared/toolsContract';

const notifiedNewIds = new Set<string>();
const notifiedOverdueIds = new Set<string>();

export type PushPermissionState = 'granted' | 'denied' | 'default' | 'unsupported';

export function isApprovalNotificationSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function getApprovalNotificationPermission(): PushPermissionState {
  if (!isApprovalNotificationSupported()) return 'unsupported';
  return Notification.permission as PushPermissionState;
}

export async function requestApprovalNotificationPermission(): Promise<PushPermissionState> {
  if (!isApprovalNotificationSupported()) return 'unsupported';
  try {
    const result = await Notification.requestPermission();
    return result as PushPermissionState;
  } catch {
    return getApprovalNotificationPermission();
  }
}

async function dispatchBrowserOrSwNotification(
  title: string,
  body: string,
  tag: string,
  proposalId: string,
  requireInteraction: boolean,
  onFocusProposal?: (proposalId: string) => void
): Promise<void> {
  if (!isApprovalNotificationSupported() || Notification.permission !== 'granted') return;

  try {
    if ('serviceWorker' in navigator) {
      const reg = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 500)),
      ]);
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, {
          body,
          icon: '/pwa-192x192.png',
          badge: '/pwa-192x192.png',
          tag,
          renotify: requireInteraction,
          requireInteraction,
          data: { proposalId },
        } as NotificationOptions);
        return;
      }
    }
  } catch {
    // Fall back to standard Web Notification API when SW is unavailable
  }

  try {
    const notif = new Notification(title, {
      body,
      icon: '/pwa-192x192.png',
      tag,
      requireInteraction,
    });
    notif.onclick = () => {
      try {
        window.focus();
      } catch {
        // ignore focus errors
      }
      onFocusProposal?.(proposalId);
      notif.close();
    };
  } catch {
    // Some mobile WebViews reject direct Notification constructor outside SW
  }
}

export async function notifyProposalAlert(
  proposal: DelegationProposalDTO,
  overdue2h: boolean,
  onFocusProposal?: (proposalId: string) => void
): Promise<void> {
  if (!isDelegationEnabled()) return;
  if (Notification.permission !== 'granted') return;

  const title = overdue2h
    ? `Reminder (2h+ pending): Approve ${proposal.delegateName}'s entry`
    : `Approval Needed · ${proposal.delegateName}`;

  const age = formatProposalAgeLabel(proposal.createdAtMs);
  const body = overdue2h
    ? `${proposal.summaryText} · Waiting ${age}. Open Munim Ji for one-tap Approve/Reject.`
    : `${proposal.summaryText} · Submitted ${age}. Tap to Approve or Reject.`;

  const tag = overdue2h ? `munimji-dlg-overdue-${proposal.id}` : `munimji-dlg-new-${proposal.id}`;
  await dispatchBrowserOrSwNotification(title, body, tag, proposal.id, overdue2h, onFocusProposal);
}

/**
 * Evaluates pending proposals for newly arrived requests and 2-hour overdue reminders
 * without sending duplicate notifications per session.
 */
export function syncApprovalAlertsForOwner(
  proposals: DelegationProposalDTO[],
  onFocusProposal?: (proposalId: string) => void
): { overdueCount: number } {
  if (!isDelegationEnabled()) return { overdueCount: 0 };

  const nowMs = Date.now();
  const pending = proposals.filter((p) => p.status === 'pending');
  let overdueCount = 0;

  for (const p of pending) {
    const overdue = isProposalOverdue2Hours(p, nowMs);
    if (overdue) overdueCount += 1;

    if (overdue && !notifiedOverdueIds.has(p.id)) {
      notifiedOverdueIds.add(p.id);
      notifiedNewIds.add(p.id);
      void notifyProposalAlert(p, true, onFocusProposal);
    } else if (!notifiedNewIds.has(p.id)) {
      notifiedNewIds.add(p.id);
      void notifyProposalAlert(p, false, onFocusProposal);
    }
  }

  return { overdueCount };
}

export function resetNotificationSessionTracking(): void {
  notifiedNewIds.clear();
  notifiedOverdueIds.clear();
}
