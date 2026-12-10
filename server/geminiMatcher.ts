import { GoogleGenAI, Type } from '@google/genai';
import type { ItemReport } from '../src/types.ts';

export interface CandidateMatchResult {
  candidate_id: string;
  confidence_score: number;
  explanation: string;
  matching_signals: string[];
  discrepancies: string[];
}

export function isGeminiConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY?.trim();
  return Boolean(key && key !== 'MY_GEMINI_API_KEY');
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured. Add it in Settings -> Secrets or server environment variables.',
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function isAllowedSupabaseImageUrl(rawUrl: string): boolean {
  const supabaseUrl = process.env.SUPABASE_URL?.trim();
  if (!supabaseUrl) return false;
  try {
    const parsedTarget = new URL(rawUrl);
    const parsedSupabase = new URL(supabaseUrl);
    if (parsedTarget.hostname !== parsedSupabase.hostname) {
      return false;
    }
    if (parsedTarget.protocol !== 'https:' && parsedTarget.protocol !== parsedSupabase.protocol) {
      return false;
    }
    return parsedTarget.pathname.includes('/storage/v1/object/');
  } catch {
    return false;
  }
}

async function fetchImageAsInlinePart(imageUrl: string | null) {
  if (!imageUrl || !isAllowedSupabaseImageUrl(imageUrl)) {
    return null;
  }
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const response = await fetch(imageUrl, { signal: controller.signal });
    clearTimeout(timeout);
    if (!response.ok) return null;

    const contentType = response.headers.get('content-type') || 'image/jpeg';
    if (!contentType.startsWith('image/')) return null;

    const buffer = await response.arrayBuffer();
    if (buffer.byteLength > 4 * 1024 * 1024) return null;

    return {
      inlineData: {
        mimeType: contentType.split(';')[0],
        data: Buffer.from(buffer).toString('base64'),
      },
    };
  } catch {
    return null;
  }
}

export async function evaluateCandidateMatches(
  sourceItem: ItemReport,
  candidates: ItemReport[],
): Promise<CandidateMatchResult[]> {
  if (candidates.length === 0) {
    return [];
  }

  const ai = getGeminiClient();

  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];

  const sourceSummary = {
    id: sourceItem.id,
    type: sourceItem.type,
    title: sourceItem.title,
    category: sourceItem.category,
    color: sourceItem.color,
    location: sourceItem.location,
    item_date: sourceItem.item_date,
    description: sourceItem.description,
    has_image: Boolean(sourceItem.image_url),
  };

  parts.push({
    text: `You are SmartMatch Campus, an AI lost-and-found assistant helping university students identify potential item matches.

CRITICAL SAFETY & ACCURACY RULES:
1. Never claim a match is 100% certain or verified. Always treat outputs as a preliminary AI suggestion requiring human ownership verification.
2. Score realistically from 0 to 95 (reserve 80-95 for strong multi-attribute alignment in category, color, description, location/date plausibility, and visual appearance if images are available; 40-79 for plausible partial matches; below 40 for weak or unlikely matches).
3. If details conflict (e.g., completely different item types, colors, brands, or found date well before lost date without explanation), lower the score and explicitly mention the discrepancy.
4. Explain clearly in 1-2 concise sentences why the items might match and what the student should verify before handover.

TARGET ${sourceItem.type.toUpperCase()} ITEM:
${JSON.stringify(sourceSummary, null, 2)}`,
  });

  const sourceImagePart = await fetchImageAsInlinePart(sourceItem.image_url);
  if (sourceImagePart) {
    parts.push({ text: `Image for TARGET item (${sourceItem.id}):` });
    parts.push(sourceImagePart);
  }

  const candidateSummaries = candidates.map((c) => ({
    id: c.id,
    type: c.type,
    title: c.title,
    category: c.category,
    color: c.color,
    location: c.location,
    item_date: c.item_date,
    description: c.description,
    has_image: Boolean(c.image_url),
  }));

  parts.push({
    text: `CANDIDATE ${candidates[0].type.toUpperCase()} ITEMS TO COMPARE:\n${JSON.stringify(candidateSummaries, null, 2)}`,
  });

  // Attach up to 4 candidate images to keep payload compact and fast
  let attachedImages = 0;
  for (const candidate of candidates) {
    if (attachedImages >= 4) break;
    const imgPart = await fetchImageAsInlinePart(candidate.image_url);
    if (imgPart) {
      parts.push({ text: `Image for candidate item (${candidate.id} - ${candidate.title}):` });
      parts.push(imgPart);
      attachedImages += 1;
    }
  }

  parts.push({
    text: 'Compare the target item against every candidate item and return a JSON array with one entry per candidate.',
  });

  const maxAttempts = 3;
  let lastError: unknown;
  let responseText = '[]';

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: { parts },
        config: {
          systemInstruction:
            'Analyze lost and found campus item reports objectively. Never assert certainty without ownership verification. Return strictly structured JSON.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                candidate_id: {
                  type: Type.STRING,
                  description: 'The UUID of the candidate item being compared.',
                },
                confidence_score: {
                  type: Type.INTEGER,
                  description: 'Likelihood score from 0 to 95.',
                },
                explanation: {
                  type: Type.STRING,
                  description:
                    'Concise 1-2 sentence explanation noting matching traits and what must be verified.',
                },
                matching_signals: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                  description: 'List of attributes that align.',
                },
                discrepancies: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                  description: 'List of differences or uncertainties.',
                },
              },
              required: [
                'candidate_id',
                'confidence_score',
                'explanation',
                'matching_signals',
                'discrepancies',
              ],
            },
          },
        },
      });
      responseText = (response.text ?? '[]').trim();
      lastError = undefined;
      break;
    } catch (err) {
      lastError = err;
      const errMsg = err instanceof Error ? err.message : String(err);
      const isTransient = errMsg.includes('503') || errMsg.includes('UNAVAILABLE') || errMsg.includes('429');
      if (!isTransient || attempt === maxAttempts) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, attempt * 800));
    }
  }

  if (lastError) {
    throw lastError;
  }

  const parsed = JSON.parse(responseText) as CandidateMatchResult[];
  if (!Array.isArray(parsed)) {
    return [];
  }

  return parsed.map((entry) => ({
    candidate_id: String(entry.candidate_id),
    confidence_score: Math.max(0, Math.min(95, Math.round(Number(entry.confidence_score) || 0))),
    explanation: String(entry.explanation || 'Potential match identified by attributes.').trim(),
    matching_signals: Array.isArray(entry.matching_signals) ? entry.matching_signals.map(String) : [],
    discrepancies: Array.isArray(entry.discrepancies) ? entry.discrepancies.map(String) : [],
  }));
}
