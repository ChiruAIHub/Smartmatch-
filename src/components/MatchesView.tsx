import { useState } from 'react';
import { Check, Loader2, ShieldAlert, Sparkles, X } from 'lucide-react';
import type { ItemMatch, ItemReport } from '../types';
import { ItemImage } from './ItemImage';

interface MatchesViewProps {
  currentUserId: string;
  matches: ItemMatch[];
  loading: boolean;
  onReviewMatch: (matchId: string, status: 'accepted' | 'rejected') => Promise<void>;
  onStartRecovery: (item: ItemReport, matchId: string) => void;
  onGoToDashboard: () => void;
}

export function MatchesView({
  currentUserId,
  matches,
  loading,
  onReviewMatch,
  onStartRecovery,
  onGoToDashboard,
}: MatchesViewProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [filterStatus, setFilterStatus] = useState<'all' | 'suggested' | 'accepted' | 'rejected'>(
    'all',
  );

  const visibleMatches = matches.filter((m) =>
    filterStatus === 'all' ? true : m.status === filterStatus,
  );

  async function handleReview(matchId: string, status: 'accepted' | 'rejected') {
    setBusyId(matchId);
    try {
      await onReviewMatch(matchId, status);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-5">
      {/* Mandatory Verification Notice */}
      <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3">
        <ShieldAlert className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
        <div className="text-xs text-amber-950 leading-relaxed">
          <p className="font-semibold">Verification Required Before Handover</p>
          <p className="mt-0.5 text-amber-900">
            Gemini AI confidence scores are preliminary suggestions only and never guarantee
            ownership. Always verify unique marks, contents, or student ID via the recovery workflow.
          </p>
        </div>
      </div>

      {/* Status Filter Bar */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {(['all', 'suggested', 'accepted', 'rejected'] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setFilterStatus(status)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors capitalize cursor-pointer ${
                filterStatus === status
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {status}
            </button>
          ))}
        </div>
        <span className="text-xs text-slate-500 font-mono">
          {visibleMatches.length} match{visibleMatches.length === 1 ? '' : 'es'}
        </span>
      </div>

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 flex items-center justify-center gap-2 text-sm text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin text-blue-700" />
          <span>Loading AI matches...</span>
        </div>
      ) : visibleMatches.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center max-w-lg mx-auto">
          <Sparkles className="w-8 h-8 text-slate-400 mx-auto mb-3 stroke-[1.5]" />
          <h3 className="font-display text-base font-semibold text-slate-900">
            No AI matches in this view yet
          </h3>
          <p className="text-xs text-slate-500 mt-1.5 mb-5 leading-relaxed">
            Open any of your reported items on the Dashboard and click &ldquo;Find Matches&rdquo;
            to compare it with opposite lost or found reports using Gemini AI.
          </p>
          <button
            type="button"
            onClick={onGoToDashboard}
            className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 cursor-pointer"
          >
            Go to Dashboard
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {visibleMatches.map((match) => {
            const lost = match.lost_item;
            const found = match.found_item;
            const isBusy = busyId === match.id;
            const canClaimFound =
              found &&
              found.user_id !== currentUserId &&
              found.status !== 'recovered' &&
              found.status !== 'closed';

            return (
              <div
                key={match.id}
                className="bg-white border border-slate-200 rounded-xl overflow-hidden"
              >
                <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
                  <div className="flex items-center gap-3 text-xs">
                    <span className="font-mono font-semibold text-blue-700 tabular-nums">
                      {match.confidence_score}% AI confidence
                    </span>
                    <span className="text-slate-300" aria-hidden="true">
                      /
                    </span>
                    <span
                      className={`font-semibold capitalize ${
                        match.status === 'accepted'
                          ? 'text-emerald-700'
                          : match.status === 'rejected'
                            ? 'text-red-700'
                            : 'text-amber-700'
                      }`}
                    >
                      {match.status}
                    </span>
                  </div>
                  <span className="text-[11px] font-mono text-slate-500">
                    {new Date(match.created_at).toLocaleDateString()}
                  </span>
                </div>

                <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-5">
                  {lost && (
                    <div className="border border-slate-200 rounded-lg overflow-hidden">
                      <ItemImage
                        src={lost.image_url}
                        alt={lost.title}
                        category={lost.category}
                        className="w-full h-36"
                      />
                      <div className="p-3.5 space-y-1">
                        <p className="text-[11px] font-semibold text-amber-800">Lost Report</p>
                        <h4 className="font-display text-sm font-bold text-slate-900">
                          {lost.title}
                        </h4>
                        <p className="text-xs text-slate-500">
                          {lost.color} · {lost.location} ·{' '}
                          <span className="font-mono">{lost.item_date}</span>
                        </p>
                        <p className="text-xs text-slate-700 pt-1">{lost.description}</p>
                      </div>
                    </div>
                  )}

                  {found && (
                    <div className="border border-slate-200 rounded-lg overflow-hidden">
                      <ItemImage
                        src={found.image_url}
                        alt={found.title}
                        category={found.category}
                        className="w-full h-36"
                      />
                      <div className="p-3.5 space-y-1">
                        <p className="text-[11px] font-semibold text-emerald-800">Found Report</p>
                        <h4 className="font-display text-sm font-bold text-slate-900">
                          {found.title}
                        </h4>
                        <p className="text-xs text-slate-500">
                          {found.color} · {found.location} ·{' '}
                          <span className="font-mono">{found.item_date}</span>
                        </p>
                        <p className="text-xs text-slate-700 pt-1">{found.description}</p>
                      </div>
                    </div>
                  )}
                </div>

                <div className="px-5 pb-4 space-y-2">
                  <p className="text-xs text-slate-700 leading-relaxed">
                    <span className="font-semibold text-slate-900">AI Assessment: </span>
                    {match.ai_explanation}
                  </p>
                  <p className="text-[11px] text-slate-500">{match.verification_note}</p>
                </div>

                <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50/50 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {match.status !== 'accepted' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleReview(match.id, 'accepted')}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                      >
                        {isBusy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Check className="w-3.5 h-3.5" />
                        )}
                        <span>Accept Match</span>
                      </button>
                    )}

                    {match.status !== 'rejected' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleReview(match.id, 'rejected')}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5 text-red-600" />
                        <span>Not a Match</span>
                      </button>
                    )}
                  </div>

                  {match.status === 'accepted' && canClaimFound && found && (
                    <button
                      type="button"
                      onClick={() => onStartRecovery(found, match.id)}
                      className="rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 cursor-pointer"
                    >
                      Start Ownership Verification
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
