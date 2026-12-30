/**
 * Compound command orchestrator adapted from Harsh-1600/jarvis (`core/agents.py`).
 * Splits safe multi-step commands (e.g. "check weather and set a 5 minute timer")
 * into sequential local steps while protecting natural questions, notes, and destructive actions.
 */
import { matchLocalCommand } from './actions';
import type { ActionType } from '../types/assistant';

const SPLIT_RE = /\s+(?:and\s+then|and|then|aproo|apram|aprom|அப்புறம்|மற்றும்)\s+|,\s+/i;

const NO_SPLIT_PREFIXES = [
  'what ', "what's ", 'whats ', 'why ', 'how ', 'when ', 'where ', 'who ', 'which ',
  'explain ', 'define ', 'describe ', 'compare ', 'difference between ',
  'tell me ', 'teach me ', 'summarize ', 'summarise ', 'translate ',
  'remember ', 'nyabagam ', 'keep in mind ', 'save note ', 'take a note ',
  'add note ', 'make a note ', 'write note ', 'note ',
  'remind ', 'set reminder ', 'set a reminder ',
  'search ', 'quick search ', 'google ', 'find ',
];

const UNSAFE_CHAIN_TYPES = new Set<ActionType>([
  'clear_history',
  'unsupported_os',
  'open_url',
  'web_search',
  'get_location',
  'forget_memory',
]);

function cleanSegment(seg: string): string {
  return seg
    .trim()
    .replace(/^(?:please|pls|kindly|hey zara|zara)\s+/i, '')
    .replace(/[.,;!?]+$/, '')
    .trim();
}

export function splitCompoundCommand(rawTask: string, language = 'en-US', maxSteps = 4): string[] | null {
  const raw = rawTask.trim();
  if (!raw || raw.length < 7) return null;

  const low = raw.toLowerCase();
  if (NO_SPLIT_PREFIXES.some((p) => low.startsWith(p))) return null;
  if (raw.includes('?') || low.includes(' between ') || low.includes(' difference ')) return null;
  if (!SPLIT_RE.test(raw)) return null;

  const parts = raw
    .split(SPLIT_RE)
    .map(cleanSegment)
    .filter((p) => p.length >= 3);

  if (parts.length < 2 || parts.length > maxSteps) return null;

  for (const seg of parts) {
    const match = matchLocalCommand(seg, language);
    if (!match || !match.action) return null;
    if (UNSAFE_CHAIN_TYPES.has(match.action.type)) return null;
  }

  return parts;
}
