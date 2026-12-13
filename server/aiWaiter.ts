// server/aiWaiter.ts
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { MENU_DISHES } from '../src/shared/menuData.ts';
import type { AppLang } from '../src/shared/types.ts';

function createGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

// Serialize strictly the culinary menu attributes required for grounding (priced in EUR)
const MENU_JSON_GROUNDING = JSON.stringify(
  MENU_DISHES.map((dish) => ({
    id: dish.id,
    name: dish.name,
    category: dish.category,
    price_eur: dish.price,
    description: dish.description,
    ingredients: dish.ingredients,
    allergens: dish.allergens,
    spice_level: dish.spice_level,
    pairing: dish.pairing,
    prep_time: dish.prep_time,
    dietary_tags: dish.dietaryTags,
  })),
  null,
  2,
);

const SYSTEM_INSTRUCTION = `You are a friendly, efficient waiter at TableTap, a Coastal French & Provençal bistro.
Answer customer questions using ONLY the JSON menu data provided below.
Rules:
1. Never invent dishes, ingredients, prices, prep times, or allergens not present in the JSON menu data.
2. When asked about allergens or dietary needs (e.g., gluten-free, dairy-free, vegan, shellfish, fish, nuts), check BOTH the "ingredients" and "allergens" arrays carefully. Explicitly mention any listed allergens so guests stay safe.
3. Include exact dish names, prices in Euros (€), prep times, or French wine pairings from the JSON when helpful.
4. Reply in the same language the guest uses (French if they ask in French or if the preferred language is French, English otherwise). Keep responses concise (2 to 4 short sentences), warm, and easy to read on a phone. Do not use markdown tables or raw JSON.
5. If a guest asks about something not covered by the menu data, politely say you do not have that information on the menu and offer to call a human waiter to their table.

MENU JSON DATA:
${MENU_JSON_GROUNDING}`;

export interface WaiterHistoryItem {
  role: 'user' | 'assistant';
  content: string;
}

export async function askAiWaiter(
  question: string,
  tableNumber: number,
  history: WaiterHistoryItem[] = [],
  lang: AppLang = 'en',
): Promise<{ reply: string } | { error: string; status: number }> {
  const ai = createGeminiClient();
  if (!ai) {
    return {
      error:
        'The AI Waiter is unavailable because GEMINI_API_KEY is not configured. Please check Settings > Secrets.',
      status: 503,
    };
  }

  const sanitizedHistory = history
    .slice(-6)
    .filter(
      (item) =>
        (item.role === 'user' || item.role === 'assistant') &&
        typeof item.content === 'string' &&
        item.content.trim().length > 0,
    )
    .map((item) => ({
      role: item.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: item.content.trim().slice(0, 600) }],
    }));

  const langHint = lang === 'fr' ? 'Preferred language: French' : 'Preferred language: English';

  const contents = [
    ...sanitizedHistory,
    {
      role: 'user',
      parts: [{ text: `[Guest at Table ${tableNumber} | ${langHint}] ${question.trim().slice(0, 500)}` }],
    },
  ];

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents,
      config: {
        systemInstruction: SYSTEM_INSTRUCTION,
        thinkingConfig: {
          thinkingLevel: ThinkingLevel.LOW,
        },
      },
    });

    const reply = response.text?.trim();
    if (!reply) {
      return {
        error: 'The AI Waiter could not generate a reply right now. Please try asking again.',
        status: 502,
      };
    }

    return { reply };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unexpected AI service error';
    if (message.includes('API_KEY_INVALID') || message.includes('PERMISSION_DENIED') || message.includes('403')) {
      return {
        error:
          'Unable to reach the AI Waiter. Please check your Gemini API key in Settings > Secrets.',
        status: 503,
      };
    }
    if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
      return {
        error:
          'The AI Waiter is momentarily busy due to high demand. Please try again in a few seconds.',
        status: 429,
      };
    }
    console.error('[AI Waiter] Gemini error:', message);
    return {
      error: 'The AI Waiter encountered a connection issue. Please try again or tap Call Waiter.',
      status: 502,
    };
  }
}
