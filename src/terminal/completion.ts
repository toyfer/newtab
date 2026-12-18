import type { CompletionCandidate } from './types';

export interface RankedCompletion extends CompletionCandidate {
  score: number;
}

function subsequence(query: string, target: string): boolean {
  let i = 0;
  for (const ch of target) if (ch === query[i]) i++;
  return i === query.length;
}

export function rankCompletions(
  candidates: CompletionCandidate[],
  query: string,
  limit = 8,
): RankedCompletion[] {
  const q = query.normalize('NFKC').trim().toLocaleLowerCase();
  const seen = new Set<string>();
  const ranked: RankedCompletion[] = [];
  for (const candidate of candidates) {
    const value = candidate.value.normalize('NFKC');
    const lower = value.toLocaleLowerCase();
    const label = (candidate.label ?? '').normalize('NFKC').toLocaleLowerCase();
    const keywords = (candidate.keywords ?? []).join(' ').normalize('NFKC').toLocaleLowerCase();
    const key = value.toLocaleLowerCase();
    if (seen.has(key)) continue;

    let score = 0;
    if (q) {
      if (lower === q) score = 1000;
      else if (lower.startsWith(q)) score = 700;
      else if (lower.split(/[\\s._-]+/).some((part) => part.startsWith(q))) score = 500;
      else if (lower.includes(q)) score = 350;
      else if (keywords.includes(q)) score = 300;
      else if (label.includes(q)) score = 250;
      else if (q.length >= 2 && subsequence(q, lower)) score = 150;
      else continue;
    }
    seen.add(key);
    ranked.push({ ...candidate, score });
  }
  return ranked
    .sort((a, b) => b.score - a.score || (b.priority ?? 0) - (a.priority ?? 0) || a.value.localeCompare(b.value))
    .slice(0, limit);
}
