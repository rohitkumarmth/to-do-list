import { GoogleGenAI } from '@google/genai';

const ai = new GoogleGenAI({
  apiKey: process.env['GEMINI_API_KEY'],
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

export interface ParsedTaskResult {
  title: string;
  description: string;
  dueDate: string | null;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  categoryName: string | null;
  recurrence: 'none' | 'daily' | 'weekly' | 'monthly';
  tags: string[];
}

export async function parseNaturalLanguageTask(
  text: string,
  todayIso: string,
  availableCategories: string[],
): Promise<ParsedTaskResult> {
  if (!process.env['GEMINI_API_KEY']) {
    throw new Error('AI parsing service is not configured. Please add GEMINI_API_KEY in Settings > Secrets.');
  }

  const prompt = `Extract structured task fields from the following natural-language input.
Today's date is ${todayIso}.
Available user categories: ${availableCategories.join(', ')}.

User input: "${text}"

Rules:
- title: Clean, concise actionable task title without trailing date/priority phrases.
- description: Optional extra context if mentioned, otherwise empty string.
- dueDate: ISO date string YYYY-MM-DD computed relative to ${todayIso} (e.g., "tomorrow" -> next day, "next Monday" -> upcoming Monday), or null if no date is implied.
- priority: One of "low", "medium", "high", "urgent". Default "medium" if unspecified.
- categoryName: Exact match from the available categories list if clearly applicable, otherwise null.
- recurrence: One of "none", "daily", "weekly", "monthly". Default "none".
- tags: Up to 4 concise lowercase keyword tags relevant to the task (without #).`;

  const models = ['gemini-3.5-flash-lite', 'gemini-4-hydrogen'] as const;
  let interaction = null;
  let lastError: unknown = null;
  for (const model of models) {
    try {
      interaction = await ai.interactions.create({
        model,
        input: prompt,
        system_instruction:
          'You are a precise task-extraction engine for a productivity platform. Return only valid JSON matching the requested schema.',
        generation_config: {
          thinking_level: 'low',
        },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              description: { type: 'string' },
              dueDate: { type: ['string', 'null'] },
              priority: {
                type: 'string',
                enum: ['low', 'medium', 'high', 'urgent'],
              },
              categoryName: { type: ['string', 'null'] },
              recurrence: {
                type: 'string',
                enum: ['none', 'daily', 'weekly', 'monthly'],
              },
              tags: {
                type: 'array',
                items: { type: 'string' },
              },
            },
            required: ['title', 'description', 'dueDate', 'priority', 'categoryName', 'recurrence', 'tags'],
          },
        },
      });
      break;
    } catch (err) {
      lastError = err;
    }
  }
  if (!interaction) {
    throw lastError instanceof Error ? lastError : new Error('AI parsing service is temporarily busy.');
  }

  const raw = interaction.output_text?.trim();
  if (!raw) {
    throw new Error('Could not parse task details from AI response.');
  }

  const parsed = JSON.parse(raw) as ParsedTaskResult;
  const validPriorities = new Set(['low', 'medium', 'high', 'urgent']);
  const validRecurrence = new Set(['none', 'daily', 'weekly', 'monthly']);

  return {
    title: (parsed.title || text).trim().slice(0, 200),
    description: typeof parsed.description === 'string' ? parsed.description.trim() : '',
    dueDate:
      typeof parsed.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.dueDate)
        ? parsed.dueDate
        : null,
    priority: validPriorities.has(parsed.priority) ? parsed.priority : 'medium',
    categoryName:
      typeof parsed.categoryName === 'string' && availableCategories.includes(parsed.categoryName)
        ? parsed.categoryName
        : null,
    recurrence: validRecurrence.has(parsed.recurrence) ? parsed.recurrence : 'none',
    tags: Array.isArray(parsed.tags)
      ? parsed.tags
          .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
          .map((t) => t.trim().toLowerCase().slice(0, 32))
          .slice(0, 4)
      : [],
  };
}
