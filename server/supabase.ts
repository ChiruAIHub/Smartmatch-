import crypto from 'node:crypto';
import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import type { NextFunction, Request, Response } from 'express';

export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.SUPABASE_URL?.trim() &&
      process.env.SUPABASE_ANON_KEY?.trim() &&
      process.env.SUPABASE_SERVICE_ROLE_KEY?.trim(),
  );
}

let cachedAdminClient: SupabaseClient | null = null;
let cachedAuthClient: SupabaseClient | null = null;

export function getSupabaseAdmin(): SupabaseClient {
  if (!isSupabaseConfigured()) {
    throw new Error(
      'Supabase is not configured. Set SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY in environment secrets.',
    );
  }
  if (!cachedAdminClient) {
    cachedAdminClient = createClient(
      process.env.SUPABASE_URL!.trim(),
      process.env.SUPABASE_SERVICE_ROLE_KEY!.trim(),
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      },
    );
  }
  return cachedAdminClient;
}

export function getSupabaseAuthClient(): SupabaseClient {
  if (!isSupabaseConfigured()) {
    throw new Error(
      'Supabase is not configured. Set SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY in environment secrets.',
    );
  }
  if (!cachedAuthClient) {
    cachedAuthClient = createClient(
      process.env.SUPABASE_URL!.trim(),
      process.env.SUPABASE_ANON_KEY!.trim(),
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      },
    );
  }
  return cachedAuthClient;
}

export interface AuthenticatedRequest extends Request {
  user?: User;
  accessToken?: string;
}

const CAMPUS_PERSONAS = {
  primary: {
    email: 'student.primary@smartmatch.campus',
    full_name: 'Aarav Sharma',
    student_id: '2026BCS042',
    department: 'B.Tech CSE',
  },
  secondary: {
    email: 'student.peer@smartmatch.campus',
    full_name: 'Diya Patel',
    student_id: '2026BCS089',
    department: 'B.Tech ECE',
  },
} as const;

export async function getOrCreateCampusStudent(personaKey: 'primary' | 'secondary' = 'primary') {
  const admin = getSupabaseAdmin();
  const preset = CAMPUS_PERSONAS[personaKey] || CAMPUS_PERSONAS.primary;

  const { data: existingProfile, error: profileErr } = await admin
    .from('profiles')
    .select('*')
    .eq('email', preset.email)
    .maybeSingle();

  if (profileErr) {
    throw profileErr;
  }
  if (existingProfile) {
    return existingProfile;
  }

  let userId: string | null = null;
  const { data: created, error: createErr } = await admin.auth.admin.createUser({
    email: preset.email,
    password: crypto.randomBytes(24).toString('hex'),
    email_confirm: true,
    user_metadata: {
      full_name: preset.full_name,
      student_id: preset.student_id,
      department: preset.department,
    },
  });

  if (created?.user) {
    userId = created.user.id;
  } else if (createErr) {
    const { data: listed } = await admin.auth.admin.listUsers({ perPage: 200 });
    const match = listed?.users?.find((u) => u.email === preset.email);
    if (match) {
      userId = match.id;
    } else {
      throw createErr;
    }
  }

  if (!userId) {
    throw new Error('Could not resolve campus student user ID.');
  }

  const { data: upserted, error: upsertErr } = await admin
    .from('profiles')
    .upsert(
      {
        id: userId,
        full_name: preset.full_name,
        email: preset.email,
        student_id: preset.student_id,
        department: preset.department,
      },
      { onConflict: 'id' },
    )
    .select('*')
    .single();

  if (upsertErr) {
    throw upsertErr;
  }
  return upserted;
}

export async function ensureProfileForUser(user: User) {
  const admin = getSupabaseAdmin();
  const metadata = (user.user_metadata ?? {}) as Record<string, unknown>;
  const fallbackName =
    typeof metadata.full_name === 'string' && metadata.full_name.trim()
      ? metadata.full_name.trim()
      : (user.email?.split('@')[0] ?? 'Campus Student');

  const { data: existing, error: fetchError } = await admin
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .maybeSingle();

  if (fetchError) {
    throw fetchError;
  }
  if (existing) {
    return existing;
  }

  const { data: inserted, error: insertError } = await admin
    .from('profiles')
    .upsert(
      {
        id: user.id,
        full_name: fallbackName,
        email: user.email ?? '',
        student_id:
          typeof metadata.student_id === 'string' && metadata.student_id.trim()
            ? metadata.student_id.trim()
            : null,
        department:
          typeof metadata.department === 'string' && metadata.department.trim()
            ? metadata.department.trim()
            : null,
      },
      { onConflict: 'id' },
    )
    .select('*')
    .single();

  if (insertError) {
    if (insertError.code === 'PGRST204' || insertError.message.includes('schema cache')) {
      throw new Error(
        `Database schema is missing a required column (${insertError.message}). Run the updated supabase/schema.sql in Supabase SQL Editor to add missing columns and reload the schema cache.`,
      );
    }
    throw insertError;
  }
  return inserted;
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
) {
  if (!isSupabaseConfigured()) {
    res.status(503).json({
      error:
        'Supabase is not configured yet. Add SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY in environment variables.',
    });
    return;
  }

  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    if (token) {
      try {
        const admin = getSupabaseAdmin();
        const { data, error } = await admin.auth.getUser(token);
        if (!error && data.user) {
          req.user = data.user;
          req.accessToken = token;
          next();
          return;
        }
      } catch (err) {
        console.error('Token check error:', err);
      }
    }
  }

  // Open campus access mode (no login wall): resolve selected campus student profile
  const personaHeader = req.headers['x-student-persona'];
  const personaKey = personaHeader === 'secondary' ? 'secondary' : 'primary';

  try {
    const profile = await getOrCreateCampusStudent(personaKey);
    req.user = {
      id: profile.id,
      email: profile.email,
      user_metadata: {
        full_name: profile.full_name,
        student_id: profile.student_id,
        department: profile.department,
      },
    } as unknown as User;
    next();
  } catch (err) {
    console.error('Campus session resolution error:', err);
    const msg = err instanceof Error ? err.message : 'Failed to initialize campus student session.';
    res.status(500).json({ error: msg });
  }
}
