import { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  PackageOpen,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { ITEM_CATEGORIES, type ItemCategory, type ItemReport, type ItemType } from '../types';
import { ItemImage } from './ItemImage';

interface DashboardViewProps {
  currentUserId: string;
  items: ItemReport[];
  loading: boolean;
  error: string | null;
  onlyMineDefault?: boolean;
  stats: {
    openItems: number;
    myReports: number;
    suggestedMatches: number;
    activeRecoveries: number;
  };
  geminiConfigured: boolean;
  onRetry: () => void;
  onOpenReportModal: (type?: ItemType) => void;
  onRunMatch: (itemId: string) => Promise<void>;
  onRequestRecovery: (item: ItemReport) => void;
  onMarkRecovered: (itemId: string) => Promise<void>;
  onDeleteItem: (itemId: string) => Promise<void>;
}

const STATUS_LABELS: Record<ItemReport['status'], { text: string; tone: string }> = {
  open: { text: 'Open', tone: 'text-blue-700' },
  matched: { text: 'AI Matched', tone: 'text-amber-700' },
  recovery_requested: { text: 'Recovery Pending', tone: 'text-amber-700' },
  recovered: { text: 'Recovered', tone: 'text-emerald-700' },
  closed: { text: 'Closed', tone: 'text-slate-500' },
};

export function DashboardView({
  currentUserId,
  items,
  loading,
  error,
  onlyMineDefault = false,
  stats,
  geminiConfigured,
  onRetry,
  onOpenReportModal,
  onRunMatch,
  onRequestRecovery,
  onMarkRecovered,
  onDeleteItem,
}: DashboardViewProps) {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | ItemType>('all');
  const [categoryFilter, setCategoryFilter] = useState<'All' | ItemCategory>('All');
  const [mineOnly, setMineOnly] = useState(onlyMineDefault);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);

  const filteredItems = items.filter((item) => {
    if (mineOnly && item.user_id !== currentUserId) return false;
    if (typeFilter !== 'all' && item.type !== typeFilter) return false;
    if (categoryFilter !== 'All' && item.category !== categoryFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      const haystack = `${item.title} ${item.description} ${item.color} ${item.location} ${item.category}`.toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });

  async function handleAction(itemId: string, fn: (id: string) => Promise<void>) {
    setBusyItemId(itemId);
    try {
      await fn(itemId);
    } finally {
      setBusyItemId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* 4-Column Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Active Campus Reports</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {stats.openItems}
          </p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">My Reported Items</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {stats.myReports}
          </p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Suggested AI Matches</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-blue-700 tabular-nums">
            {stats.suggestedMatches}
          </p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Active Recoveries</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-emerald-700 tabular-nums">
            {stats.activeRecoveries}
          </p>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by item name, color, building, or description..."
            className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Segmented Lost / Found Filter */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['all', 'lost', 'found'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTypeFilter(t)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  typeFilter === t
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t === 'all' ? 'All Items' : t === 'lost' ? 'Lost' : 'Found'}
              </button>
            ))}
          </div>

          <select
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'All' | ItemCategory)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-blue-700 focus:outline-none"
          >
            <option value="All">All Categories</option>
            {ITEM_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setMineOnly((v) => !v)}
            className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              mineOnly
                ? 'border-blue-700 bg-blue-50 text-blue-800'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            My Reports Only
          </button>
        </div>
      </div>

      {/* Error State */}
      {error && (
        <div
          role="alert"
          className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-center justify-between gap-4"
        >
          <div className="flex items-center gap-2.5 text-xs text-red-800">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={onRetry}
            className="rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-800 hover:bg-red-50 shrink-0 cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* Loading Skeleton */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="bg-white border border-slate-200 rounded-xl overflow-hidden animate-pulse"
            >
              <div className="h-44 bg-slate-100" />
              <div className="p-5 space-y-3">
                <div className="h-4 bg-slate-200 rounded w-2/3" />
                <div className="h-3 bg-slate-100 rounded w-1/2" />
                <div className="h-10 bg-slate-100 rounded w-full" />
              </div>
            </div>
          ))}
        </div>
      ) : filteredItems.length === 0 ? (
        /* Empty State */
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center max-w-lg mx-auto">
          <PackageOpen className="w-9 h-9 text-slate-400 mx-auto mb-3 stroke-[1.5]" />
          <h3 className="font-display text-base font-semibold text-slate-900">
            No matching item reports found
          </h3>
          <p className="text-xs text-slate-500 mt-1.5 mb-5 leading-relaxed">
            {items.length === 0
              ? 'Be the first student to report a lost or found campus item to start AI matching.'
              : 'Try clearing your search or category filter, or publish a new lost or found report.'}
          </p>
          <div className="flex items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => onOpenReportModal('lost')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Report Lost Item</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenReportModal('found')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <span>Report Found Item</span>
            </button>
          </div>
        </div>
      ) : (
        /* Item Grid */
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filteredItems.map((item) => {
            const isOwner = item.user_id === currentUserId;
            const statusMeta = STATUS_LABELS[item.status];
            const isBusy = busyItemId === item.id;

            return (
              <article
                key={item.id}
                className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between"
              >
                <div>
                  <ItemImage
                    src={item.image_url}
                    alt={item.title}
                    category={item.category}
                    className="w-full h-44"
                  />

                  <div className="p-5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span
                        className={`font-semibold ${
                          item.type === 'lost' ? 'text-amber-800' : 'text-emerald-800'
                        }`}
                      >
                        {item.type === 'lost' ? 'Lost Item' : 'Found Item'}
                      </span>
                      <span className={`font-medium ${statusMeta.tone}`}>
                        {statusMeta.text}
                      </span>
                    </div>

                    <h3 className="font-display text-base font-bold text-slate-900 leading-snug">
                      {item.title}
                    </h3>

                    <p className="text-xs text-slate-500">
                      {item.category} · {item.color} · {item.location} ·{' '}
                      <span className="font-mono">{item.item_date}</span>
                    </p>

                    <p className="text-xs text-slate-700 leading-relaxed line-clamp-3">
                      {item.description}
                    </p>

                    {item.reporter?.full_name && (
                      <p className="text-[11px] text-slate-500 pt-1">
                        Reported by {isOwner ? 'You' : item.reporter.full_name}
                        {item.reporter.department ? ` · ${item.reporter.department}` : ''}
                      </p>
                    )}
                  </div>
                </div>

                <div className="px-5 py-3.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 bg-slate-50/60">
                  {isOwner ? (
                    <>
                      <div className="flex items-center gap-2">
                        {item.status !== 'recovered' && (
                          <button
                            type="button"
                            disabled={isBusy || !geminiConfigured}
                            onClick={() => handleAction(item.id, onRunMatch)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                          >
                            {isBusy ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-700" />
                            ) : (
                              <Sparkles className="w-3.5 h-3.5 text-blue-700" />
                            )}
                            <span>Find Matches</span>
                          </button>
                        )}
                        {item.status !== 'recovered' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleAction(item.id, onMarkRecovered)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Mark Recovered</span>
                          </button>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleAction(item.id, onDeleteItem)}
                        aria-label={`Delete ${item.title}`}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </>
                  ) : (
                    <>
                      <span className="text-[11px] text-slate-500">
                        {item.type === 'found'
                          ? 'Think this is yours?'
                          : 'Found something similar?'}
                      </span>
                      {item.status !== 'recovered' && item.status !== 'closed' && (
                        <button
                          type="button"
                          onClick={() => onRequestRecovery(item)}
                          className="rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 cursor-pointer"
                        >
                          {item.type === 'found' ? 'Request Recovery' : 'Coordinate Return'}
                        </button>
                      )}
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
