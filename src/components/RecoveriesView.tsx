import { useState } from 'react';
import { CheckCircle2, ClipboardCheck, Loader2, MapPin, ShieldCheck, XCircle } from 'lucide-react';
import type { RecoveryRequest, RecoveryStatus } from '../types';

interface RecoveriesViewProps {
  currentUserId: string;
  recoveries: RecoveryRequest[];
  loading: boolean;
  onUpdateRecovery: (
    recoveryId: string,
    payload: {
      status?: RecoveryStatus;
      handover_location?: string | null;
      reviewer_notes?: string | null;
      verification_answer?: string;
    },
  ) => Promise<void>;
}

const STEP_LABELS: Record<RecoveryStatus, { label: string; tone: string }> = {
  requested: { label: 'Claim Submitted', tone: 'text-amber-700' },
  verification_pending: { label: 'Extra Verification Requested', tone: 'text-amber-700' },
  approved: { label: 'Verified & Approved for Handover', tone: 'text-blue-700' },
  recovered: { label: 'Recovered & Returned', tone: 'text-emerald-700' },
  rejected: { label: 'Claim Declined', tone: 'text-red-700' },
};

export function RecoveriesView({
  currentUserId,
  recoveries,
  loading,
  onUpdateRecovery,
}: RecoveriesViewProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pickupById, setPickupById] = useState<Record<string, string>>({});
  const [notesById, setNotesById] = useState<Record<string, string>>({});
  const [replyById, setReplyById] = useState<Record<string, string>>({});

  async function runUpdate(
    recoveryId: string,
    payload: Parameters<RecoveriesViewProps['onUpdateRecovery']>[1],
  ) {
    setBusyId(recoveryId);
    try {
      await onUpdateRecovery(recoveryId, payload);
    } finally {
      setBusyId(null);
    }
  }

  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 flex items-center justify-center gap-2 text-sm text-slate-500">
        <Loader2 className="w-4 h-4 animate-spin text-blue-700" />
        <span>Loading recovery workflows...</span>
      </div>
    );
  }

  if (recoveries.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center max-w-lg mx-auto">
        <ClipboardCheck className="w-8 h-8 text-slate-400 mx-auto mb-3 stroke-[1.5]" />
        <h3 className="font-display text-base font-semibold text-slate-900">
          No active recovery requests
        </h3>
        <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
          When you request recovery for a found item or receive a claim on one of your reports,
          verification questions and handover progress appear here.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {recoveries.map((rec) => {
        const isFinder = rec.finder_id === currentUserId;
        const isClaimant = rec.claimant_id === currentUserId;
        const statusInfo = STEP_LABELS[rec.status];
        const isBusy = busyId === rec.id;

        return (
          <div
            key={rec.id}
            className="bg-white border border-slate-200 rounded-xl overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 text-xs">
                <span className="font-semibold text-slate-900">
                  {rec.item?.title || 'Campus Item'}
                </span>
                <span className="text-slate-300" aria-hidden="true">
                  ·
                </span>
                <span className="text-slate-600">
                  {isFinder ? 'Incoming Claim (You are Reporter)' : 'Your Recovery Claim'}
                </span>
              </div>

              <span className={`text-xs font-semibold ${statusInfo.tone}`}>{statusInfo.label}</span>
            </div>

            <div className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <p className="text-slate-500">Claimant Student</p>
                  <p className="font-medium text-slate-900 mt-0.5">
                    {rec.claimant?.full_name || 'Student'}
                    {rec.claimant?.student_id ? ` · ${rec.claimant.student_id}` : ''}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Item Reporter</p>
                  <p className="font-medium text-slate-900 mt-0.5">
                    {rec.finder?.full_name || 'Student'}
                    {rec.finder?.department ? ` · ${rec.finder.department}` : ''}
                  </p>
                </div>
              </div>

              <div className="border-t border-slate-100 pt-4 space-y-2.5 text-xs">
                <div>
                  <p className="font-semibold text-slate-700">Verification Question</p>
                  <p className="text-slate-800 mt-0.5">{rec.verification_question}</p>
                </div>
                <div>
                  <p className="font-semibold text-slate-700">Claimant Answer</p>
                  <p className="text-slate-900 mt-0.5 bg-slate-50 border border-slate-200 rounded-lg p-3">
                    {rec.verification_answer}
                  </p>
                </div>
                {rec.additional_proof && (
                  <div>
                    <p className="font-semibold text-slate-700">Additional Proof</p>
                    <p className="text-slate-700 mt-0.5">{rec.additional_proof}</p>
                  </div>
                )}
                {rec.handover_location && (
                  <p className="inline-flex items-center gap-1.5 font-medium text-blue-800 pt-1">
                    <MapPin className="w-3.5 h-3.5" />
                    <span>Handover Location: {rec.handover_location}</span>
                  </p>
                )}
                {rec.reviewer_notes && (
                  <p className="text-slate-600">
                    <span className="font-semibold text-slate-800">Reviewer Note: </span>
                    {rec.reviewer_notes}
                  </p>
                )}
              </div>

              {/* Finder Review Controls */}
              {isFinder && rec.status !== 'recovered' && rec.status !== 'rejected' && (
                <div className="border-t border-slate-100 pt-4 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      value={pickupById[rec.id] ?? rec.handover_location ?? ''}
                      onChange={(e) =>
                        setPickupById((prev) => ({ ...prev, [rec.id]: e.target.value }))
                      }
                      placeholder="Campus pickup desk (e.g. Student Union Desk)"
                      className="rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
                    />
                    <input
                      type="text"
                      value={notesById[rec.id] ?? rec.reviewer_notes ?? ''}
                      onChange={(e) =>
                        setNotesById((prev) => ({ ...prev, [rec.id]: e.target.value }))
                      }
                      placeholder="Verification feedback or pickup timing"
                      className="rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {rec.status !== 'approved' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          runUpdate(rec.id, {
                            status: 'approved',
                            handover_location:
                              pickupById[rec.id]?.trim() || 'Campus Student Union Lost & Found Desk',
                            reviewer_notes: notesById[rec.id]?.trim() || null,
                          })
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>Approve Ownership</span>
                      </button>
                    )}

                    {rec.status === 'requested' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          runUpdate(rec.id, {
                            status: 'verification_pending',
                            reviewer_notes:
                              notesById[rec.id]?.trim() ||
                              'Please share an extra identifying detail to confirm ownership.',
                          })
                        }
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                      >
                        Request More Info
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        runUpdate(rec.id, {
                          status: 'recovered',
                          handover_location:
                            pickupById[rec.id]?.trim() || rec.handover_location || null,
                          reviewer_notes: notesById[rec.id]?.trim() || 'Handover completed.',
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Mark Recovered</span>
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        runUpdate(rec.id, {
                          status: 'rejected',
                          reviewer_notes:
                            notesById[rec.id]?.trim() ||
                            'Verification details did not match the item.',
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50 cursor-pointer"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Decline</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Claimant Controls */}
              {isClaimant && rec.status === 'verification_pending' && (
                <div className="border-t border-slate-100 pt-4 flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={replyById[rec.id] ?? ''}
                    onChange={(e) =>
                      setReplyById((prev) => ({ ...prev, [rec.id]: e.target.value }))
                    }
                    placeholder="Provide updated verification answer..."
                    className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={isBusy || !replyById[rec.id]?.trim()}
                    onClick={() =>
                      runUpdate(rec.id, {
                        verification_answer: replyById[rec.id].trim(),
                      })
                    }
                    className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
                  >
                    Resubmit Answer
                  </button>
                </div>
              )}

              {isClaimant && rec.status === 'approved' && (
                <div className="border-t border-slate-100 pt-4 flex items-center justify-between gap-3">
                  <span className="text-xs text-slate-600">
                    Already picked up your item at the campus desk?
                  </span>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => runUpdate(rec.id, { status: 'recovered' })}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Confirm Item Received</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
