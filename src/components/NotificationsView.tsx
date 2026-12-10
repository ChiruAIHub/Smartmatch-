import { Bell, Check, CheckCheck, Loader2 } from 'lucide-react';
import type { AppNotification } from '../types';

interface NotificationsViewProps {
  notifications: AppNotification[];
  loading: boolean;
  onMarkRead: (id: string) => Promise<void>;
  onMarkAllRead: () => Promise<void>;
}

export function NotificationsView({
  notifications,
  loading,
  onMarkRead,
  onMarkAllRead,
}: NotificationsViewProps) {
  const unreadCount = notifications.filter((n) => !n.is_read).length;

  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 flex items-center justify-center gap-2 text-sm text-slate-500">
        <Loader2 className="w-4 h-4 animate-spin text-blue-700" />
        <span>Loading notifications...</span>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-xs text-slate-600 font-mono">
          {unreadCount} unread · {notifications.length} total
        </p>
        {unreadCount > 0 && (
          <button
            type="button"
            onClick={onMarkAllRead}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <CheckCheck className="w-3.5 h-3.5 text-blue-700" />
            <span>Mark All Read</span>
          </button>
        )}
      </div>

      {notifications.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center max-w-lg mx-auto">
          <Bell className="w-8 h-8 text-slate-400 mx-auto mb-3 stroke-[1.5]" />
          <h3 className="font-display text-base font-semibold text-slate-900">
            No notifications yet
          </h3>
          <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
            Potential AI matches and recovery verification updates will appear here automatically.
          </p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
          {notifications.map((notif) => (
            <div
              key={notif.id}
              className={`p-4 sm:p-5 flex items-start justify-between gap-4 ${
                notif.is_read ? 'bg-white' : 'bg-blue-50/40'
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-semibold text-slate-900">{notif.title}</span>
                  {!notif.is_read && (
                    <span className="text-[11px] font-semibold text-blue-700">· Unread</span>
                  )}
                </div>
                <p className="text-xs text-slate-700 leading-relaxed">{notif.message}</p>
                <p className="text-[11px] font-mono text-slate-400">
                  {new Date(notif.created_at).toLocaleString()}
                </p>
              </div>

              {!notif.is_read && (
                <button
                  type="button"
                  onClick={() => onMarkRead(notif.id)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 shrink-0 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Read</span>
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
