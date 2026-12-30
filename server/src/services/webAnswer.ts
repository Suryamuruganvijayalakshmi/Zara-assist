/**
 * Instant web answer search adapted from Harsh-1600/jarvis (`features/web_answer.py`).
 * Uses the free DuckDuckGo Instant Answer JSON API (zero API key, strict 4s timeout).
 */
import { isSafeHttpUrl } from '../validation.js';

export interface WebAnswerResult {
  found: boolean;
  query: string;
  answer: string;
  sourceTitle: string;
  sourceUrl: string;
  message: string;
}

function trimSpoken(text: string, maxChars = 320): string {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= maxChars) return cleaned;
  const slice = cleaned.slice(0, maxChars);
  const cut = slice.lastIndexOf(' ');
  return (cut > 60 ? slice.slice(0, cut) : slice).replace(/[,;:]+$/, '') + '…';
}

interface DuckDuckGoTopic {
  Text?: string;
  FirstURL?: string;
  Topics?: DuckDuckGoTopic[];
}

interface DuckDuckGoPayload {
  Heading?: string;
  AbstractText?: string;
  AbstractURL?: string;
  Answer?: string;
  Definition?: string;
  DefinitionURL?: string;
  RelatedTopics?: DuckDuckGoTopic[];
}

export async function quickWebAnswer(rawQuery: string, timeoutMs = 4_000): Promise<WebAnswerResult> {
  const query = rawQuery.trim().replace(/[?.!]+$/, '').slice(0, 200);
  if (!query) {
    return {
      found: false,
      query: '',
      answer: '',
      sourceTitle: '',
      sourceUrl: '',
      message: 'Please tell me what you would like to look up.',
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const url = `https://api.duckduckgo.com/?format=json&no_html=1&skip_disambig=1&q=${encodeURIComponent(query)}`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Zara-Assist/1.0' },
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const payload = (await res.json()) as DuckDuckGoPayload;

    let answer = '';
    const sourceTitle = (payload.Heading ?? '').trim();
    let sourceUrl = (payload.AbstractURL ?? '').trim();

    if (payload.AbstractText?.trim()) {
      answer = payload.AbstractText.trim();
    } else if (payload.Answer?.trim()) {
      answer = payload.Answer.trim();
    } else if (payload.Definition?.trim()) {
      answer = payload.Definition.trim();
      sourceUrl = sourceUrl || (payload.DefinitionURL ?? '').trim();
    } else {
      for (const item of payload.RelatedTopics ?? []) {
        if (item.Text?.trim()) {
          answer = item.Text.trim();
          sourceUrl = item.FirstURL?.trim() ?? '';
          break;
        }
        for (const sub of item.Topics ?? []) {
          if (sub.Text?.trim()) {
            answer = sub.Text.trim();
            sourceUrl = sub.FirstURL?.trim() ?? '';
            break;
          }
        }
        if (answer) break;
      }
    }

    if (sourceUrl && !isSafeHttpUrl(sourceUrl)) {
      sourceUrl = '';
    }

    if (!answer) {
      return {
        found: false,
        query,
        answer: '',
        sourceTitle,
        sourceUrl,
        message: `No instant summary found for “${query}”. Try saying “search the web for ${query}” to open full results.`,
      };
    }

    const short = trimSpoken(answer);
    const prefix =
      sourceTitle && !short.toLowerCase().slice(0, 40).includes(sourceTitle.toLowerCase())
        ? `According to ${sourceTitle}, `
        : '';

    return {
      found: true,
      query,
      answer: short,
      sourceTitle,
      sourceUrl,
      message: `${prefix}${short}`,
    };
  } catch {
    return {
      found: false,
      query,
      answer: '',
      sourceTitle: '',
      sourceUrl: '',
      message: `Instant search couldn’t reach DuckDuckGo right now. Try “search the web for ${query}” instead.`,
    };
  } finally {
    clearTimeout(timer);
  }
}
