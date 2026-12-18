import type { CompletionCandidate } from './types';

export interface RankedCompletion extends CompletionCandidate {
  score: number;
}

const COMMAND_KEYWORDS: Record<string, string[]> = {
  calc: ['計算', '電卓', '数式', 'calculator'],
  csv: ['表', 'データ', 'カンマ区切り'],
  date: ['日付', '時刻', '日時'],
  diff: ['比較', '差分'],
  help: ['ヘルプ', '使い方', '一覧'],
  hash: ['ハッシュ', 'チェックサム', 'sha'],
  history: ['履歴', '過去の入力'],
  json: ['json', 'データ', '整形'],
  open: ['開く', 'ブックマーク', 'リンク'],
  theme: ['テーマ', '色', '外観'],
  unzip: ['解凍', '展開'],
  zip: ['圧縮', 'アーカイブ'],
};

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
  if (!q) return [];
  const seen = new Set<string>();
  const ranked: RankedCompletion[] = [];
  for (const candidate of candidates) {
    const value = candidate.value.normalize('NFKC');
    const lower = value.toLocaleLowerCase();
    const label = (candidate.label ?? '').normalize('NFKC').toLocaleLowerCase();
    const keywords = [...(candidate.keywords ?? []), ...(COMMAND_KEYWORDS[value.toLowerCase()] ?? [])]
      .join(' ').normalize('NFKC').toLocaleLowerCase();
    let score = -1;
    if (lower === q) score = 1000;
    else if (lower.startsWith(q)) score = 700;
    else if (lower.split(/[\s._-]+/).some((part) => part.startsWith(q))) score = 500;
    else if (lower.includes(q)) score = 350;
    else if (keywords.includes(q)) score = 300;
    else if (label.includes(q)) score = 250;
    else if (q.length >= 2 && subsequence(q, lower)) score = 150;
    if (score < 0) continue;
    const key = candidate.value.toLocaleLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    ranked.push({ ...candidate, score });
  }
  return ranked.sort((a, b) => b.score - a.score || (b.priority ?? 0) - (a.priority ?? 0) || a.value.localeCompare(b.value)).slice(0, limit);
}
