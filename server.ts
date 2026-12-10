import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { z } from 'zod';
import { evaluateCandidateMatches, isGeminiConfigured } from './server/geminiMatcher.ts';
import {
  type AuthenticatedRequest,
  ensureProfileForUser,
  getSupabaseAdmin,
  getSupabaseAuthClient,
  isSupabaseConfigured,
  requireAuth,
} from './server/supabase.ts';
import { ITEM_CATEGORIES, type ItemReport } from './src/types.ts';

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.set('trust proxy', 1);
app.use(express.json({ limit: '8mb' }));

// Health check for Cloud Run and monitoring
app.get('/api/health', (_req, res) => {
  res.status(200).json({
    status: 'ok',
    service: 'smartmatch-campus',
    supabaseConfigured: isSupabaseConfigured(),
    geminiConfigured: isGeminiConfigured(),
    timestamp: new Date().toISOString(),
  });
});

// Safe public configuration status (never exposes secret keys)
app.get('/api/config', (_req, res) => {
  const missingEnvVars: string[] = [];
  if (!process.env.SUPABASE_URL?.trim()) missingEnvVars.push('SUPABASE_URL');
  if (!process.env.SUPABASE_ANON_KEY?.trim()) missingEnvVars.push('SUPABASE_ANON_KEY');
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) missingEnvVars.push('SUPABASE_SERVICE_ROLE_KEY');
  if (!isGeminiConfigured()) missingEnvVars.push('GEMINI_API_KEY');

  res.json({
    supabaseConfigured: isSupabaseConfigured(),
    geminiConfigured: isGeminiConfigured(),
    schemaTables: ['profiles', 'items', 'matches', 'recoveries', 'notifications'],
    storageBucket: 'item-images',
    missingEnvVars,
    backendReachable: true,
  });
});

function requireSupabaseConfigured(res: express.Response): boolean {
  if (!isSupabaseConfigured()) {
    res.status(503).json({
      error:
        'Supabase is not configured. Set SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY in your environment variables.',
    });
    return false;
  }
  return true;
}

const registerSchema = z.object({
  email: z.string().trim().email('Please enter a valid student email address.'),
  password: z.string().min(6, 'Password must be at least 6 characters long.'),
  full_name: z.string().trim().min(2, 'Full name is required.').max(100),
  student_id: z.string().trim().max(40).optional().or(z.literal('')),
  department: z.string().trim().max(80).optional().or(z.literal('')),
  phone: z.string().trim().max(30).optional().or(z.literal('')),
});

const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.'),
  password: z.string().min(1, 'Password is required.'),
});

const profileUpdateSchema = z.object({
  full_name: z.string().trim().min(2, 'Name must be at least 2 characters.').max(100),
  student_id: z.string().trim().max(40).nullable().optional(),
  department: z.string().trim().max(80).nullable().optional(),
  phone: z.string().trim().max(30).nullable().optional(),
});

const uploadImageSchema = z.object({
  fileName: z.string().trim().min(1).max(150),
  mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  base64Data: z.string().min(10),
});

const createItemSchema = z.object({
  type: z.enum(['lost', 'found']),
  title: z.string().trim().min(2, 'Item name is required.').max(120),
  category: z.enum(ITEM_CATEGORIES),
  description: z.string().trim().min(8, 'Please add a clear description (min 8 characters).').max(1500),
  color: z.string().trim().min(2, 'Primary color is required.').max(50),
  location: z.string().trim().min(2, 'Campus location is required.').max(140),
  item_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format.'),
  image_url: z.string().url().nullable().optional(),
  verification_prompt: z.string().trim().max(300).nullable().optional(),
});

const updateItemSchema = z.object({
  status: z.enum(['open', 'matched', 'recovery_requested', 'recovered', 'closed']).optional(),
  title: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().min(8).max(1500).optional(),
  location: z.string().trim().min(2).max(140).optional(),
});

const createRecoverySchema = z.object({
  item_id: z.string().uuid('Invalid item identifier.'),
  match_id: z.string().uuid().nullable().optional(),
  verification_question: z.string().trim().min(3).max(300),
  verification_answer: z.string().trim().min(3, 'Please provide your ownership verification details.').max(1000),
  additional_proof: z.string().trim().max(800).nullable().optional(),
});

const updateRecoverySchema = z.object({
  status: z
    .enum(['requested', 'verification_pending', 'approved', 'recovered', 'rejected'])
    .optional(),
  handover_location: z.string().trim().max(200).nullable().optional(),
  reviewer_notes: z.string().trim().max(600).nullable().optional(),
  verification_question: z.string().trim().min(3).max(300).optional(),
  verification_answer: z.string().trim().min(2).max(1000).optional(),
});

// Authentication Routes
app.post('/api/auth/register', async (req, res) => {
  if (!requireSupabaseConfigured(res)) return;

  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration data.' });
    return;
  }

  const { email, password, full_name, student_id, department, phone } = parsed.data;

  try {
    const authClient = getSupabaseAuthClient();
    const admin = getSupabaseAdmin();

    const { data: createdData, error: createError } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        full_name,
        student_id: student_id || null,
        department: department || null,
      },
    });

    if (createError) {
      const msg = createError.message.toLowerCase().includes('already')
        ? 'An account with this email already exists. Please use Sign In instead.'
        : createError.message;
      res.status(400).json({ error: msg });
      return;
    }

    if (!createdData.user) {
      res.status(400).json({ error: 'Registration did not return a user account.' });
      return;
    }

    const { data: profile, error: profileError } = await admin
      .from('profiles')
      .upsert(
        {
          id: createdData.user.id,
          full_name,
          email,
          student_id: student_id || null,
          department: department || null,
          phone: phone || null,
        },
        { onConflict: 'id' },
      )
      .select('*')
      .single();

    if (profileError) {
      console.error('Profile creation error:', profileError);
      const hint =
        profileError.code === 'PGRST204' || profileError.message.includes('schema cache')
          ? 'Please run the updated supabase/schema.sql in Supabase SQL Editor and retry.'
          : profileError.message;
      res.status(500).json({ error: `Account created, but profile setup failed: ${hint}` });
      return;
    }

    // Welcome notification
    await admin.from('notifications').insert({
      user_id: createdData.user.id,
      type: 'system',
      title: 'Welcome to SmartMatch Campus',
      message: 'Your student account is active. You can now report lost or found items and run AI matching.',
    });

    const { data: signInData, error: signInError } = await authClient.auth.signInWithPassword({
      email,
      password,
    });

    if (signInError || !signInData.session) {
      res.status(201).json({
        user: { id: createdData.user.id, email: createdData.user.email },
        profile,
        accessToken: null,
        emailConfirmationRequired: false,
      });
      return;
    }

    res.status(201).json({
      user: { id: createdData.user.id, email: createdData.user.email },
      profile,
      accessToken: signInData.session.access_token,
      emailConfirmationRequired: false,
    });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ error: 'Unable to complete student registration.' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  if (!requireSupabaseConfigured(res)) return;

  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid login credentials.' });
    return;
  }

  try {
    const authClient = getSupabaseAuthClient();
    const { data, error } = await authClient.auth.signInWithPassword({
      email: parsed.data.email,
      password: parsed.data.password,
    });

    if (error || !data.user || !data.session) {
      res.status(401).json({ error: error?.message || 'Invalid email or password.' });
      return;
    }

    const profile = await ensureProfileForUser(data.user);

    res.json({
      user: { id: data.user.id, email: data.user.email },
      profile,
      accessToken: data.session.access_token,
    });
  } catch (err) {
    console.error('Login error:', err);
    const msg = err instanceof Error ? err.message : 'Unable to sign in right now.';
    res.status(500).json({ error: msg });
  }
});

app.post('/api/auth/logout', (_req, res) => {
  res.json({ ok: true });
});

app.get('/api/session', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const profile = await ensureProfileForUser(req.user!);
    res.json({
      user: { id: req.user!.id, email: req.user!.email },
      profile,
    });
  } catch (err) {
    console.error('Session profile fetch error:', err);
    const msg = err instanceof Error ? err.message : 'Failed to load student profile.';
    res.status(500).json({ error: msg });
  }
});

app.get('/api/auth/me', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const profile = await ensureProfileForUser(req.user!);
    res.json({
      user: { id: req.user!.id, email: req.user!.email },
      profile,
    });
  } catch (err) {
    console.error('Profile fetch error:', err);
    res.status(500).json({ error: 'Failed to load student profile.' });
  }
});

app.patch('/api/profile', requireAuth, async (req: AuthenticatedRequest, res) => {
  const parsed = profileUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid profile update.' });
    return;
  }

  try {
    const admin = getSupabaseAdmin();
    const { data, error } = await admin
      .from('profiles')
      .update({
        full_name: parsed.data.full_name,
        student_id: parsed.data.student_id || null,
        department: parsed.data.department || null,
        phone: parsed.data.phone || null,
      })
      .eq('id', req.user!.id)
      .select('*')
      .single();

    if (error) {
      res.status(400).json({ error: error.message });
      return;
    }

    res.json({ profile: data });
  } catch (err) {
    console.error('Profile update error:', err);
    res.status(500).json({ error: 'Failed to update student profile.' });
  }
});

// Upload item image to Supabase Storage bucket "item-images"
app.post('/api/items/upload', requireAuth, async (req: AuthenticatedRequest, res) => {
  const parsed = uploadImageSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please upload a valid JPEG, PNG, or WebP image.' });
    return;
  }

  try {
    const cleanBase64 = parsed.data.base64Data.replace(/^data:image\/[a-zA-Z+]+;base64,/, '');
    const buffer = Buffer.from(cleanBase64, 'base64');

    if (buffer.byteLength === 0 || buffer.byteLength > 5 * 1024 * 1024) {
      res.status(400).json({ error: 'Image size must be under 5 MB.' });
      return;
    }

    const extMap: Record<string, string> = {
      'image/jpeg': 'jpg',
      'image/png': 'png',
      'image/webp': 'webp',
    };
    const ext = extMap[parsed.data.mimeType] || 'jpg';
    const safeStem = parsed.data.fileName
      .replace(/\.[^.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 40) || 'item';
    const objectPath = `${req.user!.id}/${Date.now()}-${safeStem}.${ext}`;

    const admin = getSupabaseAdmin();
    const { error: uploadError } = await admin.storage
      .from('item-images')
      .upload(objectPath, buffer, {
        contentType: parsed.data.mimeType,
        upsert: false,
      });

    if (uploadError) {
      res.status(400).json({
        error: `Image upload failed: ${uploadError.message}. Verify that the "item-images" bucket exists in Supabase Storage.`,
      });
      return;
    }

    const { data: publicData } = admin.storage.from('item-images').getPublicUrl(objectPath);

    res.status(201).json({
      imageUrl: publicData.publicUrl,
      path: objectPath,
    });
  } catch (err) {
    console.error('Upload error:', err);
    res.status(500).json({ error: 'Failed to upload image to Supabase Storage.' });
  }
});

// Items CRUD & Filtering
app.get('/api/items', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const admin = getSupabaseAdmin();
    const type = typeof req.query.type === 'string' ? req.query.type : '';
    const category = typeof req.query.category === 'string' ? req.query.category : '';
    const status = typeof req.query.status === 'string' ? req.query.status : '';
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const mine = req.query.mine === 'true';

    let query = admin
      .from('items')
      .select('*, reporter:profiles!items_user_id_fkey(id, full_name, department)')
      .order('created_at', { ascending: false })
      .limit(100);

    if (type === 'lost' || type === 'found') {
      query = query.eq('type', type);
    }
    if (category && category !== 'All') {
      query = query.eq('category', category);
    }
    if (status && status !== 'all') {
      query = query.eq('status', status);
    }
    if (mine) {
      query = query.eq('user_id', req.user!.id);
    }

    const { data, error } = await query;
    if (error) {
      res.status(400).json({ error: error.message });
      return;
    }

    let items = (data ?? []) as ItemReport[];
    if (search) {
      items = items.filter((item) => {
        const haystack = [
          item.title,
          item.description,
          item.color,
          item.location,
          item.category,
          item.reporter?.full_name ?? '',
        ]
          .join(' ')
          .toLowerCase();
        return haystack.includes(search);
      });
    }

    res.json({ items });
  } catch (err) {
    console.error('Fetch items error:', err);
    res.status(500).json({ error: 'Failed to load campus items.' });
  }
});

app.post('/api/items', requireAuth, async (req: AuthenticatedRequest, res) => {
  const parsed = createItemSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid item report data.' });
    return;
  }

  try {
    await ensureProfileForUser(req.user!);
    const admin = getSupabaseAdmin();

    const { data, error } = await admin
      .from('items')
      .insert({
        user_id: req.user!.id,
        type: parsed.data.type,
        title: parsed.data.title,
        category: parsed.data.category,
        description: parsed.data.description,
        color: parsed.data.color,
        location: parsed.data.location,
        item_date: parsed.data.item_date,
        image_url: parsed.data.image_url || null,
        verification_prompt: parsed.data.verification_prompt || null,
        status: 'open',
      })
      .select('*, reporter:profiles!items_user_id_fkey(id, full_name, department)')
      .single();

    if (error) {
      res.status(400).json({ error: error.message });
      return;
    }

    res.status(201).json({ item: data });
  } catch (err) {
    console.error('Create item error:', err);
    res.status(500).json({ error: 'Failed to save item report.' });
  }
});

app.patch('/api/items/:id', requireAuth, async (req: AuthenticatedRequest, res) => {
  const itemId = req.params.id;
  const parsed = updateItemSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid item update.' });
    return;
  }

  try {
    const admin = getSupabaseAdmin();
    const { data: existing, error: fetchError } = await admin
      .from('items')
      .select('id, user_id')
      .eq('id', itemId)
      .maybeSingle();

    if (fetchError || !existing) {
      res.status(404).json({ error: 'Item report not found.' });
      return;
    }
    if (existing.user_id !== req.user!.id) {
      res.status(403).json({ error: 'You can only modify your own item reports.' });
      return;
    }

    const { data, error } = await admin
      .from('items')
      .update(parsed.data)
      .eq('id', itemId)
      .select('*, reporter:profiles!items_user_id_fkey(id, full_name, department)')
      .single();

    if (error) {
      res.status(400).json({ error: error.message });
      return;
    }

    res.json({ item: data });
  } catch (err) {
    console.error('Update item error:', err);
    res.status(500).json({ error: 'Failed to update item report.' });
  }
});

app.delete('/api/items/:id', requireAuth, async (req: AuthenticatedRequest, res) => {
  const itemId = req.params.id;
  try {
    const admin = getSupabaseAdmin();
    const { data: existing, error: fetchError } = await admin
      .from('items')
      .select('id, user_id')
      .eq('id', itemId)
      .maybeSingle();

    if (fetchError || !existing) {
      res.status(404).json({ error: 'Item report not found.' });
      return;
    }
    if (existing.user_id !== req.user!.id) {
      res.status(403).json({ error: 'You can only delete your own item reports.' });
      return;
    }

    const { error } = await admin.from('items').delete().eq('id', itemId);
    if (error) {
      res.status(400).json({ error: error.message });
      return;
    }

    res.json({ deleted: true, id: itemId });
  } catch (err) {
    console.error('Delete item error:', err);
    res.status(500).json({ error: 'Failed to delete item report.' });
  }
});

// AI Matching Routes
app.get('/api/matches', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const admin = getSupabaseAdmin();
    const { data: myItems, error: myItemsError } = await admin
      .from('items')
      .select('id')
      .eq('user_id', req.user!.id);

    if (myItemsError) {
      res.status(400).json({ error: myItemsError.message });
      return;
    }

    const myIds = (myItems ?? []).map((row) => row.id as string);
    if (myIds.length === 0) {
      res.json({ matches: [] });
      return;
    }

    const idList = myIds.join(',');
    const { data, error } = await admin
      .from('matches')
      .select(
        `*,
        lost_item:items!matches_lost_item_id_fkey(*, reporter:profiles!items_user_id_fkey(id, full_name, department)),
        found_item:items!matches_found_item_id_fkey(*, reporter:profiles!items_user_id_fkey(id, full_name, department))`,
      )
      .or(`lost_item_id.in.(${idList}),found_item_id.in.(${idList})`)
      .order('confidence_score', { ascending: false });

    if (error) {
      res.status(400).json({ error: error.message });
      return;
    }

    res.json({ matches: data ?? [] });
  } catch (err) {
    console.error('Fetch matches error:', err);
    res.status(500).json({ error: 'Failed to load AI matches.' });
  }
});

app.post('/api/matches/run', requireAuth, async (req: AuthenticatedRequest, res) => {
  const bodySchema = z.object({ itemId: z.string().uuid('Valid itemId is required.') });
  const parsed = bodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid itemId.' });
    return;
  }

  if (!isGeminiConfigured()) {
    res.status(503).json({
      error:
        'GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in Settings -> Secrets to run AI matching.',
    });
    return;
  }

  try {
    const admin = getSupabaseAdmin();
    const { data: sourceItem, error: sourceError } = await admin
      .from('items')
      .select('*, reporter:profiles!items_user_id_fkey(id, full_name, department)')
      .eq('id', parsed.data.itemId)
      .maybeSingle();

    if (sourceError || !sourceItem) {
      res.status(404).json({ error: 'Source item report not found.' });
      return;
    }

    const oppositeType = sourceItem.type === 'lost' ? 'found' : 'lost';
    const { data: candidatesRaw, error: candError } = await admin
      .from('items')
      .select('*, reporter:profiles!items_user_id_fkey(id, full_name, department)')
      .eq('type', oppositeType)
      .in('status', ['open', 'matched', 'recovery_requested'])
      .order('created_at', { ascending: false })
      .limit(20);

    if (candError) {
      res.status(400).json({ error: candError.message });
      return;
    }

    const allCandidates = (candidatesRaw ?? []) as ItemReport[];
    // Prioritize same-category candidates first, cap at 8 for crisp latency
    const prioritized = [
      ...allCandidates.filter((c) => c.category === sourceItem.category),
      ...allCandidates.filter((c) => c.category !== sourceItem.category),
    ].slice(0, 8);

    if (prioritized.length === 0) {
      res.json({
        evaluatedCount: 0,
        savedMatches: [],
        message: `No active ${oppositeType} reports are available to compare yet.`,
      });
      return;
    }

    const aiResults = await evaluateCandidateMatches(sourceItem as ItemReport, prioritized);
    const savedMatches = [];

    for (const result of aiResults) {
      const candidate = prioritized.find((c) => c.id === result.candidate_id);
      if (!candidate) continue;
      if (result.confidence_score < 35) continue;

      const lostItem = sourceItem.type === 'lost' ? sourceItem : candidate;
      const foundItem = sourceItem.type === 'found' ? sourceItem : candidate;

      const { data: existingMatch } = await admin
        .from('matches')
        .select('id, status')
        .eq('lost_item_id', lostItem.id)
        .eq('found_item_id', foundItem.id)
        .maybeSingle();

      // Do not overwrite matches already accepted or rejected by a student
      if (existingMatch && existingMatch.status !== 'suggested') {
        continue;
      }

      const signalSuffix =
        result.matching_signals.length > 0
          ? ` Matching traits: ${result.matching_signals.slice(0, 3).join(', ')}.`
          : '';
      const discrepancySuffix =
        result.discrepancies.length > 0
          ? ` Check before handover: ${result.discrepancies.slice(0, 2).join(', ')}.`
          : '';
      const fullExplanation = `${result.explanation}${signalSuffix}${discrepancySuffix}`.slice(0, 1200);

      const { data: upserted, error: upsertError } = await admin
        .from('matches')
        .upsert(
          {
            lost_item_id: lostItem.id,
            found_item_id: foundItem.id,
            confidence_score: result.confidence_score,
            ai_explanation: fullExplanation,
            verification_note:
              'AI match suggestion only. Ownership verification is required before handover.',
            status: 'suggested',
          },
          { onConflict: 'lost_item_id,found_item_id' },
        )
        .select(
          `*,
          lost_item:items!matches_lost_item_id_fkey(*, reporter:profiles!items_user_id_fkey(id, full_name, department)),
          found_item:items!matches_found_item_id_fkey(*, reporter:profiles!items_user_id_fkey(id, full_name, department))`,
        )
        .single();

      if (upsertError || !upserted) continue;
      savedMatches.push(upserted);

      // Notify item owners on newly discovered strong/moderate matches
      if (!existingMatch && result.confidence_score >= 45) {
        const notificationsToInsert = [
          {
            user_id: lostItem.user_id,
            type: 'match',
            title: `Potential match found (${result.confidence_score}% confidence)`,
            message: `AI flagged a found "${foundItem.title}" near ${foundItem.location} that may match your lost "${lostItem.title}". Review and verify ownership before claiming.`,
            related_item_id: lostItem.id,
            related_match_id: upserted.id,
          },
        ];
        if (foundItem.user_id !== lostItem.user_id) {
          notificationsToInsert.push({
            user_id: foundItem.user_id,
            type: 'match',
            title: `Potential owner match (${result.confidence_score}% confidence)`,
            message: `A lost "${lostItem.title}" report may match the "${foundItem.title}" you found. Ownership verification is required before handover.`,
            related_item_id: foundItem.id,
            related_match_id: upserted.id,
          });
        }
        await admin.from('notifications').insert(notificationsToInsert);
      }
    }

    res.json({
      evaluatedCount: prioritized.length,
      savedMatches,
      message:
        savedMatches.length > 0
          ? `Found ${savedMatches.length} potential match${savedMatches.length === 1 ? '' : 'es'} requiring verification.`
          : 'No likely matches above confidence threshold were found yet.',
    });
  } catch (err) {
    console.error('AI matching error:', err);
    const message = err instanceof Error ? err.message : 'AI matching failed.';
    res.status(500).json({ error: `Gemini AI matching error: ${message}` });
  }
});

app.patch('/api/matches/:id', requireAuth, async (req: AuthenticatedRequest, res) => {
  const matchId = req.params.id;
  const parsed = z.object({ status: z.enum(['accepted', 'rejected']) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Match status must be "accepted" or "rejected".' });
    return;
  }

  try {
    const admin = getSupabaseAdmin();
    const { data: match, error: matchError } = await admin
      .from('matches')
      .select(
        `*,
        lost_item:items!matches_lost_item_id_fkey(id, user_id, title, status),
        found_item:items!matches_found_item_id_fkey(id, user_id, title, status)`,
      )
      .eq('id', matchId)
      .maybeSingle();

    if (matchError || !match) {
      res.status(404).json({ error: 'Match record not found.' });
      return;
    }

    const isParticipant =
      match.lost_item?.user_id === req.user!.id || match.found_item?.user_id === req.user!.id;
    if (!isParticipant) {
      res.status(403).json({ error: 'Only participants of this match can review it.' });
      return;
    }

    const { data: updated, error: updateError } = await admin
      .from('matches')
      .update({
        status: parsed.data.status,
        reviewed_by: req.user!.id,
      })
      .eq('id', matchId)
      .select(
        `*,
        lost_item:items!matches_lost_item_id_fkey(*, reporter:profiles!items_user_id_fkey(id, full_name, department)),
        found_item:items!matches_found_item_id_fkey(*, reporter:profiles!items_user_id_fkey(id, full_name, department))`,
      )
      .single();

    if (updateError) {
      res.status(400).json({ error: updateError.message });
      return;
    }

    if (parsed.data.status === 'accepted') {
      if (match.lost_item?.status === 'open') {
        await admin.from('items').update({ status: 'matched' }).eq('id', match.lost_item.id);
      }
      if (match.found_item?.status === 'open') {
        await admin.from('items').update({ status: 'matched' }).eq('id', match.found_item.id);
      }
    }

    const counterpartId =
      match.lost_item?.user_id === req.user!.id
        ? match.found_item?.user_id
        : match.lost_item?.user_id;

    if (counterpartId && counterpartId !== req.user!.id) {
      await admin.from('notifications').insert({
        user_id: counterpartId,
        type: 'match',
        title:
          parsed.data.status === 'accepted'
            ? 'Suggested match accepted'
            : 'Suggested match dismissed',
        message:
          parsed.data.status === 'accepted'
            ? `A student accepted the match between "${match.lost_item?.title}" and "${match.found_item?.title}". Proceed to ownership verification.`
            : `A student marked the suggested match for "${match.found_item?.title}" as not a match.`,
        related_match_id: matchId,
      });
    }

    res.json({ match: updated });
  } catch (err) {
    console.error('Update match error:', err);
    res.status(500).json({ error: 'Failed to update match status.' });
  }
});

// Recovery Workflow Routes
app.get('/api/recoveries', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const admin = getSupabaseAdmin();
    const { data, error } = await admin
      .from('recoveries')
      .select(
        `*,
        item:items!recoveries_item_id_fkey(*),
        claimant:profiles!recoveries_claimant_id_fkey(id, full_name, email, student_id, department),
        finder:profiles!recoveries_finder_id_fkey(id, full_name, email, student_id, department)`,
      )
      .or(`claimant_id.eq.${req.user!.id},finder_id.eq.${req.user!.id}`)
      .order('created_at', { ascending: false });

    if (error) {
      res.status(400).json({ error: error.message });
      return;
    }

    res.json({ recoveries: data ?? [] });
  } catch (err) {
    console.error('Fetch recoveries error:', err);
    res.status(500).json({ error: 'Failed to load recovery workflows.' });
  }
});

app.post('/api/recoveries', requireAuth, async (req: AuthenticatedRequest, res) => {
  const parsed = createRecoverySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid recovery request.' });
    return;
  }

  try {
    await ensureProfileForUser(req.user!);
    const admin = getSupabaseAdmin();

    const { data: item, error: itemError } = await admin
      .from('items')
      .select('id, user_id, title, type, status')
      .eq('id', parsed.data.item_id)
      .maybeSingle();

    if (itemError || !item) {
      res.status(404).json({ error: 'Item report not found.' });
      return;
    }

    if (item.user_id === req.user!.id) {
      res.status(400).json({
        error:
          'You cannot submit a recovery claim on your own report. Only another student can claim or coordinate return.',
      });
      return;
    }

    if (item.status === 'recovered' || item.status === 'closed') {
      res.status(400).json({ error: 'This item has already been recovered or closed.' });
      return;
    }

    const { data: created, error: createError } = await admin
      .from('recoveries')
      .insert({
        item_id: item.id,
        match_id: parsed.data.match_id || null,
        claimant_id: req.user!.id,
        finder_id: item.user_id,
        verification_question: parsed.data.verification_question,
        verification_answer: parsed.data.verification_answer,
        additional_proof: parsed.data.additional_proof || null,
        status: 'requested',
      })
      .select(
        `*,
        item:items!recoveries_item_id_fkey(*),
        claimant:profiles!recoveries_claimant_id_fkey(id, full_name, email, student_id, department),
        finder:profiles!recoveries_finder_id_fkey(id, full_name, email, student_id, department)`,
      )
      .single();

    if (createError) {
      res.status(400).json({ error: createError.message });
      return;
    }

    await admin
      .from('items')
      .update({ status: 'recovery_requested' })
      .eq('id', item.id)
      .in('status', ['open', 'matched']);

    await admin.from('notifications').insert({
      user_id: item.user_id,
      type: 'recovery',
      title: `New recovery request for "${item.title}"`,
      message:
        'A student submitted ownership verification details. Review their answer before approving handover.',
      related_item_id: item.id,
      related_recovery_id: created.id,
    });

    res.status(201).json({ recovery: created });
  } catch (err) {
    console.error('Create recovery error:', err);
    res.status(500).json({ error: 'Failed to submit recovery request.' });
  }
});

app.patch('/api/recoveries/:id', requireAuth, async (req: AuthenticatedRequest, res) => {
  const recoveryId = req.params.id;
  const parsed = updateRecoverySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid recovery update.' });
    return;
  }

  try {
    const admin = getSupabaseAdmin();
    const { data: existing, error: fetchError } = await admin
      .from('recoveries')
      .select('*, item:items!recoveries_item_id_fkey(id, title)')
      .eq('id', recoveryId)
      .maybeSingle();

    if (fetchError || !existing) {
      res.status(404).json({ error: 'Recovery request not found.' });
      return;
    }

    const isFinder = existing.finder_id === req.user!.id;
    const isClaimant = existing.claimant_id === req.user!.id;

    if (!isFinder && !isClaimant) {
      res.status(403).json({ error: 'You do not have permission to update this recovery.' });
      return;
    }

    if (parsed.data.status && !isFinder) {
      // Allow claimant only to confirm receipt if already approved -> recovered
      const canClaimantConfirm =
        existing.status === 'approved' && parsed.data.status === 'recovered';
      if (!canClaimantConfirm) {
        res.status(403).json({
          error: 'Only the item reporter can approve, request extra verification, or reject claims.',
        });
        return;
      }
    }

    const updatePayload: Record<string, unknown> = {};
    if (parsed.data.status) updatePayload.status = parsed.data.status;
    if (parsed.data.handover_location !== undefined && isFinder) {
      updatePayload.handover_location = parsed.data.handover_location;
    }
    if (parsed.data.reviewer_notes !== undefined && isFinder) {
      updatePayload.reviewer_notes = parsed.data.reviewer_notes;
    }
    if (parsed.data.verification_question !== undefined && isFinder) {
      updatePayload.verification_question = parsed.data.verification_question;
    }
    if (parsed.data.verification_answer !== undefined && isClaimant) {
      updatePayload.verification_answer = parsed.data.verification_answer;
      if (!parsed.data.status) {
        updatePayload.status = 'requested';
      }
    }

    const { data: updated, error: updateError } = await admin
      .from('recoveries')
      .update(updatePayload)
      .eq('id', recoveryId)
      .select(
        `*,
        item:items!recoveries_item_id_fkey(*),
        claimant:profiles!recoveries_claimant_id_fkey(id, full_name, email, student_id, department),
        finder:profiles!recoveries_finder_id_fkey(id, full_name, email, student_id, department)`,
      )
      .single();

    if (updateError) {
      res.status(400).json({ error: updateError.message });
      return;
    }

    if (parsed.data.status === 'recovered') {
      await admin.from('items').update({ status: 'recovered' }).eq('id', existing.item_id);
      if (existing.match_id) {
        await admin.from('matches').update({ status: 'accepted' }).eq('id', existing.match_id);
      }
    } else if (parsed.data.status === 'rejected') {
      await admin.from('items').update({ status: 'open' }).eq('id', existing.item_id);
    }

    const notifyUserId = isFinder ? existing.claimant_id : existing.finder_id;
    const itemTitle = existing.item?.title || 'item';
    const statusLabels: Record<string, string> = {
      verification_pending: 'Additional verification requested',
      approved: 'Ownership verified — handover approved',
      recovered: 'Item marked as recovered',
      rejected: 'Recovery claim declined',
      requested: 'Verification answer updated',
    };

    const nextStatus = (updatePayload.status as string) || existing.status;
    await admin.from('notifications').insert({
      user_id: notifyUserId,
      type: 'recovery',
      title: `${statusLabels[nextStatus] || 'Recovery updated'}: "${itemTitle}"`,
      message:
        parsed.data.reviewer_notes ||
        (parsed.data.handover_location
          ? `Pickup location: ${parsed.data.handover_location}`
          : `Recovery status is now ${nextStatus.replace('_', ' ')}.`),
      related_item_id: existing.item_id,
      related_recovery_id: recoveryId,
    });

    res.json({ recovery: updated });
  } catch (err) {
    console.error('Update recovery error:', err);
    res.status(500).json({ error: 'Failed to update recovery status.' });
  }
});

// Notifications Routes
app.get('/api/notifications', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const admin = getSupabaseAdmin();
    const { data, error } = await admin
      .from('notifications')
      .select('*')
      .eq('user_id', req.user!.id)
      .order('created_at', { ascending: false })
      .limit(40);

    if (error) {
      res.status(400).json({ error: error.message });
      return;
    }

    res.json({ notifications: data ?? [] });
  } catch (err) {
    console.error('Fetch notifications error:', err);
    res.status(500).json({ error: 'Failed to load notifications.' });
  }
});

app.patch('/api/notifications/:id/read', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const admin = getSupabaseAdmin();
    const { data, error } = await admin
      .from('notifications')
      .update({ is_read: true })
      .eq('id', req.params.id)
      .eq('user_id', req.user!.id)
      .select('*')
      .maybeSingle();

    if (error) {
      res.status(400).json({ error: error.message });
      return;
    }
    if (!data) {
      res.status(404).json({ error: 'Notification not found.' });
      return;
    }

    res.json({ notification: data });
  } catch (err) {
    console.error('Read notification error:', err);
    res.status(500).json({ error: 'Failed to update notification.' });
  }
});

app.post('/api/notifications/read-all', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const admin = getSupabaseAdmin();
    const { error } = await admin
      .from('notifications')
      .update({ is_read: true })
      .eq('user_id', req.user!.id)
      .eq('is_read', false);

    if (error) {
      res.status(400).json({ error: error.message });
      return;
    }

    res.json({ ok: true });
  } catch (err) {
    console.error('Read-all notifications error:', err);
    res.status(500).json({ error: 'Failed to mark notifications as read.' });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API route not found.' });
        return;
      }
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(500).send('Production build missing. Run npm run build.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SmartMatch Campus server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
