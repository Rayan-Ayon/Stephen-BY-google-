import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { KeyRound, X } from 'lucide-react';
import { toast } from 'sonner';
import { useWorkspace } from '../../workspaceContext';
import { GlassDraggableModal } from './CohortGlassPrimitives';

interface CohortJoinCodeModalProps {
  open: boolean;
  onClose: () => void;
}

export const CohortJoinCodeModal: React.FC<CohortJoinCodeModalProps> = ({ open, onClose }) => {
  const { requestJoinWorkspace } = useWorkspace();
  const [code, setCode] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!code.trim()) {
      setError('Enter your coaching institute secret code.');
      return;
    }
    setSubmitting(true);
    const res = await requestJoinWorkspace(code.trim(), note.trim());
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error || 'Unable to submit join request.');
      return;
    }
    toast.success(`Request sent to ${res.orgName || 'the institute'}. You will be notified once approved.`);
    setCode('');
    setNote('');
    onClose();
  };

  return (
    <GlassDraggableModal open={open} onClose={onClose} maxWidthClass="max-w-md">
      <form onSubmit={handleSubmit} className="flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 border-b border-white/[0.06] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-[#F59E0B]" strokeWidth={1.75} />
            <h2 className="text-sm font-semibold text-[#F4F4F5]">Join Coaching Workspace</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[#71717A] hover:text-[#F4F4F5]"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-xs text-[#A1A1AA] leading-relaxed">
            Enter the secret workspace code shared by your IELTS coaching institute along with a short note so your instructor can assign you to the right batch.
          </p>

          <div>
            <label className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
              Secret Join Code
            </label>
            <input
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="e.g., STPH-XXXX-2026"
              className="w-full h-10 px-3 rounded-[12px] cohort-glass-well text-sm font-mono text-[#F4F4F5] placeholder:text-[#71717A] focus:outline-none focus:border-white/[0.2]"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
              Short Note for Instructor
            </label>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={3}
              placeholder="Your full name, batch name, or student roll number..."
              className="w-full p-3 rounded-[12px] cohort-glass-well text-xs text-[#F4F4F5] placeholder:text-[#71717A] focus:outline-none focus:border-white/[0.2]"
            />
          </div>

          {error && (
            <p className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-lg px-3 py-2">
              {error}
            </p>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-white/[0.06] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-lg text-xs font-medium text-[#A1A1AA] hover:text-[#F4F4F5]"
          >
            Cancel
          </button>
          <motion.button
            type="submit"
            whileTap={{ scale: 0.96 }}
            disabled={submitting || !code.trim()}
            className="h-9 px-4 rounded-full bg-[#F59E0B] hover:bg-[#D97706] text-[#0B0C0F] text-xs font-semibold disabled:opacity-40 transition-colors"
          >
            {submitting ? 'Sending Request...' : 'Request to Join'}
          </motion.button>
        </div>
      </form>
    </GlassDraggableModal>
  );
};
