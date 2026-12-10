export type ItemType = 'lost' | 'found';

export const ITEM_CATEGORIES = [
  'Electronics',
  'IDs & Cards',
  'Bags & Wallets',
  'Keys',
  'Books & Notes',
  'Accessories',
  'Clothing',
  'Other',
] as const;

export type ItemCategory = (typeof ITEM_CATEGORIES)[number];

export type ItemStatus =
  | 'open'
  | 'matched'
  | 'recovery_requested'
  | 'recovered'
  | 'closed';

export type MatchStatus = 'suggested' | 'accepted' | 'rejected';

export type RecoveryStatus =
  | 'requested'
  | 'verification_pending'
  | 'approved'
  | 'recovered'
  | 'rejected';

export type NotificationType = 'match' | 'recovery' | 'system';

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  student_id: string | null;
  department: string | null;
  phone: string | null;
  created_at: string;
  updated_at?: string;
}

export interface ItemReport {
  id: string;
  user_id: string;
  type: ItemType;
  title: string;
  category: ItemCategory;
  description: string;
  color: string;
  location: string;
  item_date: string;
  image_url: string | null;
  verification_prompt: string | null;
  status: ItemStatus;
  created_at: string;
  updated_at?: string;
  reporter?: {
    id: string;
    full_name: string;
    department: string | null;
  } | null;
}

export interface ItemMatch {
  id: string;
  lost_item_id: string;
  found_item_id: string;
  confidence_score: number;
  ai_explanation: string;
  verification_note: string;
  status: MatchStatus;
  reviewed_by: string | null;
  created_at: string;
  updated_at?: string;
  lost_item?: ItemReport | null;
  found_item?: ItemReport | null;
}

export interface RecoveryRequest {
  id: string;
  item_id: string;
  match_id: string | null;
  claimant_id: string;
  finder_id: string;
  verification_question: string;
  verification_answer: string;
  additional_proof: string | null;
  handover_location: string | null;
  status: RecoveryStatus;
  reviewer_notes: string | null;
  created_at: string;
  updated_at?: string;
  item?: ItemReport | null;
  claimant?: {
    id: string;
    full_name: string;
    email: string;
    student_id: string | null;
    department: string | null;
  } | null;
  finder?: {
    id: string;
    full_name: string;
    email: string;
    student_id: string | null;
    department: string | null;
  } | null;
}

export interface AppNotification {
  id: string;
  user_id: string;
  type: NotificationType;
  title: string;
  message: string;
  related_item_id: string | null;
  related_match_id: string | null;
  related_recovery_id: string | null;
  is_read: boolean;
  created_at: string;
}

export interface PublicConfig {
  supabaseConfigured: boolean;
  geminiConfigured: boolean;
  schemaTables: string[];
  storageBucket: string;
  missingEnvVars?: string[];
  backendReachable?: boolean;
  configError?: string;
}
