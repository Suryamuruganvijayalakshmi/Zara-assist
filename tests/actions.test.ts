import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { matchLocalCommand, normalizeUrl } from '../src/services/actions.js';
import { evaluateMathQuery, formatDuration, parseTimerDurationMs } from '../src/services/calculator.js';
import { splitCompoundCommand } from '../src/services/orchestrator.js';
import { extractWakeCommand } from '../src/services/speech.js';

describe('normalizeUrl', () => {
  it('accepts safe domains and URLs and blocks unsafe schemes', () => {
    assert.equal(normalizeUrl('example.com'), 'https://example.com');
    assert.equal(normalizeUrl('https://openai.com'), 'https://openai.com');
    assert.equal(normalizeUrl('javascript:alert(1)'), null);
    assert.equal(normalizeUrl('data:text/plain,hello'), null);
    assert.equal(normalizeUrl('notepad'), null);
  });
});

describe('matchLocalCommand', () => {
  it('reads current time locally without confirmation', () => {
    const match = matchLocalCommand('What time is it?', 'en-US');
    assert.ok(match);
    assert.equal(match.action?.type, 'read_time');
    assert.equal(match.action?.status, 'confirmed');
    assert.equal(match.action?.requiresConfirmation, false);
  });

  it('requires confirmation before deleting history', () => {
    const match = matchLocalCommand('delete my chat history');
    assert.ok(match);
    assert.equal(match.action?.type, 'clear_history');
    assert.equal(match.action?.requiresConfirmation, true);
    assert.equal(match.action?.status, 'pending_confirmation');
  });

  it('requires confirmation before creating a reminder or note', () => {
    const reminder = matchLocalCommand('Remind me to drink water');
    assert.equal(reminder?.action?.type, 'create_reminder');
    assert.equal(reminder?.action?.requiresConfirmation, true);

    const note = matchLocalCommand('Take a note: passport expires in May');
    assert.equal(note?.action?.type, 'create_note');
    assert.equal(note?.action?.requiresConfirmation, true);
  });

  it('honestly marks unsupported OS settings as unavailable', () => {
    const match = matchLocalCommand('turn off wifi');
    assert.ok(match);
    assert.equal(match.action?.type, 'unsupported_os');
    assert.equal(match.action?.status, 'unavailable');
  });

  it('refuses arbitrary app launches honestly', () => {
    const match = matchLocalCommand('open Spotify');
    assert.ok(match);
    assert.equal(match.action?.type, 'unsupported_os');
    assert.equal(match.action?.status, 'unavailable');
  });

  it('requires confirmation for web searches and URL opens', () => {
    const search = matchLocalCommand('search the web for weather');
    assert.equal(search?.action?.type, 'web_search');
    assert.equal(search?.action?.requiresConfirmation, true);
    assert.ok(search?.action?.payload?.url?.startsWith('https://duckduckgo.com/?q='));

    const open = matchLocalCommand('open github.com');
    assert.equal(open?.action?.type, 'open_url');
    assert.equal(open?.action?.payload?.url, 'https://github.com');
    assert.equal(open?.action?.requiresConfirmation, true);
  });
});

describe('extractWakeCommand', () => {
  it('extracts commands starting with wake phrase', () => {
    assert.equal(extractWakeCommand('Hey Zara, what time is it?'), 'what time is it?');
    assert.equal(extractWakeCommand('zara play focus audio'), 'play focus audio');
    assert.equal(extractWakeCommand('hello world'), null);
  });
});

describe('calculator & timers', () => {
  it('evaluates arithmetic and percentage expressions safely', () => {
    assert.equal(evaluateMathQuery('calculate 15% of 240')?.value, 36);
    assert.equal(evaluateMathQuery('20 percent off 80')?.value, 64);
    assert.equal(evaluateMathQuery('what is (12 + 8) * 3')?.value, 60);
    assert.equal(evaluateMathQuery('10 / 0'), null);
    assert.equal(evaluateMathQuery('hello world'), null);
  });

  it('parses natural timer durations and formats countdowns', () => {
    const t = parseTimerDurationMs('Set a 5 minute tea timer');
    assert.ok(t);
    assert.equal(t.durationMs, 300_000);
    assert.match(t.label, /tea/i);
    assert.equal(formatDuration(300_000), '5:00');
    assert.equal(formatDuration(3_661_000), '1:01:01');
  });

  it('matches daily briefing, timer, and math local commands', () => {
    assert.equal(matchLocalCommand('Daily briefing')?.action?.type, 'daily_briefing');
    assert.equal(matchLocalCommand('Set a 30 second timer')?.action?.type, 'set_timer');
    assert.equal(matchLocalCommand('Calculate 48 * 12')?.action?.payload?.result, '576');
  });

  it('matches weather, quick answer, analytics, memory, schedules, and compound orchestration', () => {
    assert.equal(matchLocalCommand('weather in Chennai')?.action?.payload?.city, 'Chennai');
    assert.equal(matchLocalCommand('quick search photosynthesis')?.action?.type, 'quick_answer');
    assert.equal(matchLocalCommand('zara analytics')?.action?.type, 'analytics');
    assert.equal(matchLocalCommand('My name is Arjun')?.action?.type, 'remember_fact');
    assert.equal(matchLocalCommand('forget my memories')?.action?.requiresConfirmation, true);
    assert.equal(matchLocalCommand('daily 9 am standup reminder')?.action?.type, 'add_schedule');

    const steps = splitCompoundCommand('check weather and set a 5 minute timer');
    assert.deepEqual(steps, ['check weather', 'set a 5 minute timer']);
    assert.equal(splitCompoundCommand('difference between Java and Python'), null);
    assert.equal(splitCompoundCommand('check weather and delete chat history'), null);
  });
});
