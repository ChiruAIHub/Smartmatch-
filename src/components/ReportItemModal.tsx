import { useState } from 'react';
import { AlertCircle, ImagePlus, Loader2, Sparkles, X } from 'lucide-react';
import { createItemReport, runAiMatching, uploadItemImage } from '../lib/api';
import { ITEM_CATEGORIES, type ItemCategory, type ItemReport, type ItemType } from '../types';

interface ReportItemModalProps {
  initialType?: ItemType;
  geminiConfigured: boolean;
  onClose: () => void;
  onCreated: (item: ItemReport, matchSummary: string | null) => void;
}

export function ReportItemModal({
  initialType = 'lost',
  geminiConfigured,
  onClose,
  onCreated,
}: ReportItemModalProps) {
  const [type, setType] = useState<ItemType>(initialType);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ItemCategory>('Electronics');
  const [color, setColor] = useState('');
  const [location, setLocation] = useState('');
  const [itemDate, setItemDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [description, setDescription] = useState('');
  const [verificationPrompt, setVerificationPrompt] = useState('');
  const [runMatchAfterSave, setRunMatchAfterSave] = useState(geminiConfigured);

  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [uploadedImageUrl, setUploadedImageUrl] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    const allowed = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowed.includes(file.type)) {
      setError('Only JPEG, PNG, or WebP images are supported.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Please select an image smaller than 5 MB.');
      return;
    }

    setError(null);
    setUploadingImage(true);

    try {
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Failed to read image file.'));
        reader.readAsDataURL(file);
      });

      setImagePreview(base64Data);
      const uploaded = await uploadItemImage({
        fileName: file.name,
        mimeType: file.type as 'image/jpeg' | 'image/png' | 'image/webp',
        base64Data,
      });
      setUploadedImageUrl(uploaded.imageUrl);
    } catch (err) {
      setImagePreview(null);
      setUploadedImageUrl(null);
      setError(err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      setUploadingImage(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (uploadingImage) return;
    setError(null);
    setSubmitting(true);
    setStatusMessage('Saving report to Supabase...');

    try {
      const { item } = await createItemReport({
        type,
        title,
        category,
        description,
        color,
        location,
        item_date: itemDate,
        image_url: uploadedImageUrl,
        verification_prompt: verificationPrompt.trim() || null,
      });

      let matchSummary: string | null = null;
      if (runMatchAfterSave && geminiConfigured) {
        setStatusMessage('Running Gemini AI comparison against campus reports...');
        try {
          const matchResult = await runAiMatching(item.id);
          matchSummary = matchResult.message;
        } catch (matchErr) {
          matchSummary =
            matchErr instanceof Error
              ? `Item saved, but AI matching could not complete: ${matchErr.message}`
              : 'Item saved, but AI matching failed.';
        }
      }

      onCreated(item, matchSummary);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create report.');
    } finally {
      setSubmitting(false);
      setStatusMessage(null);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[1px] flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-modal-title"
    >
      <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-xl shadow-lg my-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <h2 id="report-modal-title" className="font-display text-lg font-bold text-slate-900">
              Report Campus Item
            </h2>
            <p className="text-xs text-slate-500">
              Provide accurate details to help SmartMatch Campus locate or verify the owner.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close report modal"
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[82vh] overflow-y-auto">
          {/* Type Switch */}
          <div>
            <span className="block text-xs font-medium text-slate-700 mb-1.5">Report Type</span>
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setType('lost')}
                className={`py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  type === 'lost'
                    ? 'bg-white text-amber-800 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                I Lost an Item
              </button>
              <button
                type="button"
                onClick={() => setType('found')}
                className={`py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  type === 'found'
                    ? 'bg-white text-emerald-800 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                I Found an Item
              </button>
            </div>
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="item-title"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Item Name
              </label>
              <input
                id="item-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Logitech MX Master 3S Mouse"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
              />
            </div>

            <div>
              <label
                htmlFor="item-category"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Category
              </label>
              <select
                id="item-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as ItemCategory)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
              >
                {ITEM_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label
                htmlFor="item-color"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Primary Color
              </label>
              <input
                id="item-color"
                type="text"
                required
                value={color}
                onChange={(e) => setColor(e.target.value)}
                placeholder="Matte Black"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
              />
            </div>

            <div>
              <label
                htmlFor="item-location"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Campus Location
              </label>
              <input
                id="item-location"
                type="text"
                required
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Central Library 2F"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
              />
            </div>

            <div>
              <label
                htmlFor="item-date"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                {type === 'lost' ? 'Date Lost' : 'Date Found'}
              </label>
              <input
                id="item-date"
                type="date"
                required
                value={itemDate}
                onChange={(e) => setItemDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="item-description"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Description & Identifying Marks
            </label>
            <textarea
              id="item-description"
              required
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Brand, model, scratches, case color, keychain, or contents inside..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
            />
          </div>

          {type === 'found' && (
            <div>
              <label
                htmlFor="item-verification-prompt"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Ownership Verification Question (Recommended for Found Items)
              </label>
              <input
                id="item-verification-prompt"
                type="text"
                value={verificationPrompt}
                onChange={(e) => setVerificationPrompt(e.target.value)}
                placeholder="e.g. What sticker is on the inner flap, or what is the lockscreen wallpaper?"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Claimants must answer this question when requesting recovery.
              </p>
            </div>
          )}

          {/* Image Upload */}
          <div>
            <span className="block text-xs font-medium text-slate-700 mb-1.5">
              Item Photo (Uploaded to Supabase Storage: item-images)
            </span>
            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4">
              {imagePreview ? (
                <img
                  src={imagePreview}
                  alt="Uploaded preview"
                  className="w-24 h-20 object-cover rounded-md border border-slate-200 bg-white shrink-0"
                />
              ) : (
                <div className="w-24 h-20 rounded-md border border-slate-200 bg-white flex items-center justify-center text-slate-400 shrink-0">
                  <ImagePlus className="w-6 h-6" />
                </div>
              )}

              <div className="flex-1 space-y-1.5">
                <label className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer">
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleFileChange}
                    className="sr-only"
                  />
                  {uploadingImage ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-700" />
                      <span>Uploading photo...</span>
                    </>
                  ) : (
                    <span>{uploadedImageUrl ? 'Replace Photo' : 'Choose Image (Max 5 MB)'}</span>
                  )}
                </label>
                <p className="text-[11px] text-slate-500">
                  {uploadedImageUrl
                    ? 'Photo uploaded cleanly and ready for Gemini multimodal matching.'
                    : 'JPEG, PNG, or WebP. Photos significantly improve AI match accuracy.'}
                </p>
              </div>
            </div>
          </div>

          {/* AI Matching Checkbox */}
          <label className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3 cursor-pointer">
            <input
              type="checkbox"
              checked={runMatchAfterSave}
              disabled={!geminiConfigured}
              onChange={(e) => setRunMatchAfterSave(e.target.checked)}
              className="mt-0.5 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
            />
            <div className="text-xs">
              <span className="font-semibold text-slate-900 inline-flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-blue-700" />
                Run Gemini AI matching automatically after saving
              </span>
              <p className="text-slate-500 mt-0.5">
                {geminiConfigured
                  ? 'Compares this report against opposite lost/found items and notifies potential matches.'
                  : 'GEMINI_API_KEY is not configured on the server yet.'}
              </p>
            </div>
          </label>

          <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-200">
            <span className="text-xs text-slate-500">{statusMessage || ''}</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || uploadingImage}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
              >
                {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{submitting ? 'Submitting...' : 'Publish Report'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
