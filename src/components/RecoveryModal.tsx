import { useState } from 'react';
import { AlertCircle, Loader2, ShieldCheck, X } from 'lucide-react';
import { createRecoveryRequest } from '../lib/api';
import type { ItemReport, RecoveryRequest } from '../types';

interface RecoveryModalProps {
  item: ItemReport;
  matchId?: string | null;
  onClose: () => void;
  onCreated: (recovery: RecoveryRequest) => void;
}

export function RecoveryModal({ item, matchId = null, onClose, onCreated }: RecoveryModalProps) {
  const defaultQuestion =
    item.verification_prompt?.trim() ||
    'Describe two unique identifying details (stickers, serial digits, contents, or wear marks) to verify ownership.';

  const [verificationAnswer, setVerificationAnswer] = useState('');
  const [additionalProof, setAdditionalProof] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const { recovery } = await createRecoveryRequest({
        item_id: item.id,
        match_id: matchId,
        verification_question: defaultQuestion,
        verification_answer: verificationAnswer,
        additional_proof: additionalProof.trim() || null,
      });
      onCreated(recovery);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit recovery request.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[1px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="recovery-modal-title"
    >
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-lg">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <h2 id="recovery-modal-title" className="font-display text-lg font-bold text-slate-900">
              Request Item Recovery
            </h2>
            <p className="text-xs text-slate-500">
              Ownership verification is required before campus handover.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close recovery modal"
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-1">
            <p className="font-semibold text-slate-900">{item.title}</p>
            <p className="text-slate-600">
              {item.category} · {item.color} · {item.location}
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800"
            >
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <span className="block text-xs font-medium text-slate-700 mb-1">
              Ownership Verification Question
            </span>
            <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 leading-relaxed">
              {defaultQuestion}
            </p>
          </div>

          <div>
            <label
              htmlFor="verification-answer"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Your Verification Answer
            </label>
            <textarea
              id="verification-answer"
              required
              rows={3}
              value={verificationAnswer}
              onChange={(e) => setVerificationAnswer(e.target.value)}
              placeholder="Provide specific details only the real owner would know..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
            />
          </div>

          <div>
            <label
              htmlFor="additional-proof"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Additional Proof / Contact Preference (Optional)
            </label>
            <input
              id="additional-proof"
              type="text"
              value={additionalProof}
              onChange={(e) => setAdditionalProof(e.target.value)}
              placeholder="e.g. Can show invoice / student ID at Student Union Desk"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
            />
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-slate-200">
            <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-500">
              <ShieldCheck className="w-3.5 h-3.5 text-slate-400" />
              Reviewed by the item reporter
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
              >
                {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{submitting ? 'Submitting...' : 'Submit Claim'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
