import { useState } from 'react';
import { CheckCircle2, Loader2, Save } from 'lucide-react';
import { updateStudentProfile } from '../lib/api';
import type { Profile } from '../types';

interface ProfileViewProps {
  profile: Profile;
  onUpdated: (profile: Profile) => void;
}

export function ProfileView({ profile, onUpdated }: ProfileViewProps) {
  const [fullName, setFullName] = useState(profile.full_name);
  const [studentId, setStudentId] = useState(profile.student_id ?? '');
  const [department, setDepartment] = useState(profile.department ?? '');
  const [phone, setPhone] = useState(profile.phone ?? '');
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSavedNotice(false);
    setSaving(true);

    try {
      const { profile: updated } = await updateStudentProfile({
        full_name: fullName,
        student_id: studentId.trim() || null,
        department: department.trim() || null,
        phone: phone.trim() || null,
      });
      onUpdated(updated);
      setSavedNotice(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save profile.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-xl bg-white border border-slate-200 rounded-xl p-6 space-y-5">
      <div>
        <h2 className="font-display text-lg font-bold text-slate-900">Student Profile</h2>
        <p className="text-xs text-slate-500 mt-1">
          Keep your campus details up to date so finders and owners can verify handover smoothly.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800"
        >
          {error}
        </div>
      )}

      {savedNotice && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-700" />
          <span>Student profile updated.</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Campus Email</label>
          <input
            type="email"
            disabled
            value={profile.email}
            className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-500"
          />
        </div>

        <div>
          <label
            htmlFor="profile-name"
            className="block text-xs font-medium text-slate-700 mb-1"
          >
            Full Name
          </label>
          <input
            id="profile-name"
            type="text"
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="profile-student-id"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Student ID
            </label>
            <input
              id="profile-student-id"
              type="text"
              value={studentId}
              onChange={(e) => setStudentId(e.target.value)}
              placeholder="2026BCS042"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
            />
          </div>

          <div>
            <label
              htmlFor="profile-department"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Department
            </label>
            <input
              id="profile-department"
              type="text"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              placeholder="B.Tech CSE"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="profile-phone"
            className="block text-xs font-medium text-slate-700 mb-1"
          >
            Phone Number
          </label>
          <input
            id="profile-phone"
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+91 98765 43210"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
          />
        </div>

        <div className="pt-2">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span>{saving ? 'Saving...' : 'Save Changes'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
