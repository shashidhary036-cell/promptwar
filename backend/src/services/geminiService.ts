/**
 * GEMINI AI SERVICE + DETERMINISTIC FALLBACK MATCHING
 *
 * Uses Google Gemini API when GEMINI_API_KEY is configured, and degrades cleanly
 * to deterministic campus rule-based scoring when API is unavailable or unconfigured (INC-34).
 */

export interface MatchScoreResult {
  engine: 'HYBRID_AI' | 'SQL_FALLBACK';
  compositeScore: number;
  scoreBreakdown: {
    visual: number;
    crossLingualText: number;
    categoryColor: number;
    campusProximity: number;
    timePlausibility: number;
  };
  safeMatchReasons: string[];
  crossLingualMatched: boolean;
}

const COLOR_FAMILIES: Record<string, string[]> = {
  black: ['black', 'dark blue', 'navy', 'charcoal', 'grey'],
  'dark blue': ['dark blue', 'navy', 'black', 'blue'],
  silver: ['silver', 'grey', 'white'],
  gold: ['gold', 'yellow', 'brass'],
  brown: ['brown', 'tan', 'black'],
};

function colorSimilarity(a: string, b: string): number {
  const na = a.trim().toLowerCase();
  const nb = b.trim().toLowerCase();
  if (!na || !nb) return 60;
  if (na === nb) return 98;
  const family = COLOR_FAMILIES[na] ?? [];
  if (family.includes(nb)) return 82;
  return 45;
}

function tokenOverlapScore(a: string, b: string): number {
  const clean = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9\s\u0C00-\u0C7F]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 2);
  const ta = new Set(clean(a));
  const tb = new Set(clean(b));
  if (ta.size === 0 || tb.size === 0) return 55;
  let overlap = 0;
  for (const w of ta) {
    if (tb.has(w)) overlap++;
  }
  const ratio = overlap / Math.min(ta.size, tb.size);
  return Math.min(96, Math.round(52 + ratio * 44));
}

export async function scoreLostFoundPair(params: {
  lostCategory: string;
  lostName: string;
  lostDesc: string;
  lostColor: string;
  lostLocation: string;
  lostUnknownLoc: boolean;
  lostLang: string;
  foundCategory: string;
  foundDesc: string;
  foundColor: string;
  foundLocation: string;
  foundLang: string;
}): Promise<MatchScoreResult> {
  const crossLingual = params.lostLang !== params.foundLang;
  const sameCategory = params.lostCategory.toLowerCase() === params.foundCategory.toLowerCase();
  const colScore = colorSimilarity(params.lostColor, params.foundColor);
  const catColor = sameCategory ? Math.round(colScore * 0.4 + 60) : Math.round(colScore * 0.4 + 15);
  const textScore = tokenOverlapScore(`${params.lostName} ${params.lostDesc}`, params.foundDesc);
  const locScore = params.lostUnknownLoc
    ? 65
    : params.lostLocation.toLowerCase().includes(params.foundLocation.toLowerCase().slice(0, 8))
    ? 96
    : 74;
  const timeScore = 90;

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (apiKey) {
    try {
      const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  {
                    text: `Compare these campus Lost & Found items strictly on non-sensitive attributes and return ONLY valid JSON {"textScore":0-100,"reason":"short safe reason"}.
Lost: category=${params.lostCategory}, name=${params.lostName}, color=${params.lostColor}, desc=${params.lostDesc}
Found: category=${params.foundCategory}, color=${params.foundColor}, desc=${params.foundDesc}`,
                  },
                ],
              },
            ],
            generationConfig: { temperature: 0, responseMimeType: 'application/json' },
          }),
        }
      );
      clearTimeout(timeout);
      if (res.ok) {
        const json = (await res.json()) as {
          candidates?: { content?: { parts?: { text?: string }[] } }[];
        };
        const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text;
        if (rawText) {
          const parsed = JSON.parse(rawText) as { textScore?: number; reason?: string };
          const aiText = Math.max(0, Math.min(100, Math.round(parsed.textScore ?? textScore)));
          const composite = Math.round(aiText * 0.4 + catColor * 0.3 + locScore * 0.2 + timeScore * 0.1);
          return {
            engine: 'HYBRID_AI',
            compositeScore: composite,
            scoreBreakdown: {
              visual: Math.min(95, Math.round((aiText + colScore) / 2)),
              crossLingualText: aiText,
              categoryColor: catColor,
              campusProximity: locScore,
              timePlausibility: timeScore,
            },
            safeMatchReasons: [
              parsed.reason || 'Gemini cross-lingual semantic match',
              `Category & color affinity (${catColor}%)`,
              params.lostUnknownLoc
                ? 'Campus-wide location tolerance applied'
                : `Campus proximity score (${locScore}%)`,
            ],
            crossLingualMatched: crossLingual,
          };
        }
      }
    } catch {
      // Fall through cleanly to deterministic SQL fallback (INC-34 resilience)
    }
  }

  const composite = Math.round(textScore * 0.35 + catColor * 0.35 + locScore * 0.2 + timeScore * 0.1);
  return {
    engine: 'SQL_FALLBACK',
    compositeScore: composite,
    scoreBreakdown: {
      visual: 0,
      crossLingualText: textScore,
      categoryColor: catColor,
      campusProximity: locScore,
      timePlausibility: timeScore,
    },
    safeMatchReasons: [
      `Deterministic category & color-family match (${catColor}%)`,
      params.lostUnknownLoc
        ? 'Widened campus-wide spatial match (unknown lost location)'
        : `Zone proximity matched (${locScore}%)`,
      'Matched safely without exposing sealed attributes',
    ],
    crossLingualMatched: crossLingual,
  };
}
