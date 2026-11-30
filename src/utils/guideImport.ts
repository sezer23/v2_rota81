import { CATEGORY_DEFINITIONS, normalizeTag } from '../data/categories';
import type { AiGuideNote, AiGuideSource } from '../types';

const headings = [
  'Önerilen Süre',
  'Kategori',
  'En İyi Zaman',
  'Süre Notu',
  'Giriş Özeti',
  'Tanıtım',
  'Detaylı Hikaye',
  'Detaylı Hikaye / Tarihçe',
  'Kaçırılmaması Gereken Detaylar',
  'Rehber Tüyosu',
  'Yakında Ne Yenir?',
] as const;

type Heading = (typeof headings)[number];

const listItem = /^\s*(?:[-+*•–—]|\d+[.)])\s+/u;

export function splitGuideDurationNote(bestTime: string) {
  // Older cards can contain this heading on its own line or after the time range.
  const heading = /(?:^|\r?\n[ \t]*|[ \t]+)(?:#{1,6}[ \t]*)?(?:\*\*|__)?(?:\d+[.)][ \t]*)?(?:\*\*|__)?Süre[ \t]+Notu(?:\*\*|__)?[ \t]*(?::(?:\*\*|__)?|(?=\r?$))/imu;
  const match = heading.exec(bestTime);
  if (!match) return { bestTime, durationNote: '' };
  return {
    bestTime: bestTime.slice(0, match.index).trim(),
    durationNote: bestTime.slice(match.index + match[0].length).trim(),
  };
}

function fold(text: string) {
  return text.toLocaleLowerCase('tr-TR').normalize('NFD')
    .replace(/\p{M}/gu, '').replace(/ı/gu, 'i');
}

export function guideStoryBody(story: string) {
  return story.replace(
    /^\s*(?:#{1,6}[ \t]*)?(?:\d+[.)][ \t]*)?(?:\*\*|__)?Detaylı[ \t]+H[iİı]k[aâ]ye(?:[ \t]*\/[ \t]*Tarihçe)?(?:\*\*|__)?[ \t]*(?::(?:\*\*|__)?|(?=\r?\n|$))\s*/iu,
    '',
  );
}

export function parseGuideImport(input: string): Partial<AiGuideNote> {
  const sections = new Map<Heading, string[]>();
  const sources = new Map<string, AiGuideSource>();
  let activeSection: string[] | undefined;

  function cleanText(text: string) {
    return text
      .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+(?:\([^\s()]*\)[^\s)]*)*)\)/giu, (_, title: string, uri: string) => {
        sources.set(uri, sources.get(uri) ?? { title: title.trim(), uri });
        return '';
      })
      .replace(/\*\*(.+?)\*\*|__(.+?)__/gu, '$1$2')
      .replace(/&#(?:x20|32);/giu, ' ')
      .trim();
  }

  for (const line of input.normalize('NFC').split(/\r\n?|\n/u)) {
    const colon = line.indexOf(':');
    const label = (colon < 0 ? line : line.slice(0, colon)).trim()
      .replace(/^#{1,6}\s*/u, '')
      .replace(/\*\*|__/gu, '')
      .replace(/^\d+[.)]\s*/u, '')
      .trim();
    const heading = headings.find((name) => fold(name) === fold(label));
    if (heading) {
      if (sections.has(heading)) throw new Error('“' + heading + '” başlığı birden fazla kez yer alıyor.');
      activeSection = [];
      sections.set(heading, activeSection);
      if (colon >= 0) activeSection.push(line.slice(colon + 1).replace(/^(?:\*\*|__)/u, ''));
    } else {
      activeSection?.push(line);
    }
  }

  function sectionText(heading: Heading) {
    return cleanText(sections.get(heading)?.join('\n') ?? '');
  }

  function readSection(heading: Heading) {
    const text = sectionText(heading);
    if (!text) throw new Error('“' + heading + '” bölümü eksik veya boş.');
    return text;
  }

  const durationText = readSection('Önerilen Süre');
  const durationMatch = durationText.match(/^(\d+)(?:\s*(?:dakika|dk))?\.?(?=\s|$)/iu);
  const duration = Number(durationMatch?.[1]);
  if (!durationMatch || !Number.isSafeInteger(duration) || duration < 0) {
    throw new Error('Önerilen süreyi dakika olarak girin. Örneğin “60 dk.”');
  }

  const category = readSection('Kategori');
  const knownCategory = CATEGORY_DEFINITIONS.find(({ label, shortLabel }) =>
    fold(label) === fold(category) || fold(shortLabel) === fold(category),
  );
  const usesLegacySummary = !sections.has('Giriş Özeti') && sections.has('Tanıtım');
  const summary = readSection(usesLegacySummary ? 'Tanıtım' : 'Giriş Özeti');
  const detailedStory = sectionText('Detaylı Hikaye') || sectionText('Detaylı Hikaye / Tarihçe');
  const [intro, ...storyParagraphs] = usesLegacySummary && !detailedStory
    ? summary.split(/\n\s*\n/u)
    : [summary];
  const detailLines = sections.get('Kaçırılmaması Gereken Detaylar') ?? [];
  const hasListItems = detailLines.some((line) => listItem.test(line));
  const details: string[] = [];
  for (const line of detailLines) {
    const detail = cleanText(line.replace(listItem, ''));
    if (!detail) continue;
    if (hasListItems && !listItem.test(line) && details.length > 0) {
      details[details.length - 1] += ' ' + detail;
    } else {
      details.push(detail);
    }
  }
  if (!details.length) throw new Error('“Kaçırılmaması Gereken Detaylar” bölümü eksik veya boş.');

  const { bestTime, durationNote } = splitGuideDurationNote(readSection('En İyi Zaman'));
  const explicitDurationNote = cleanText(sections.get('Süre Notu')?.join('\n') ?? '');
  const tip = readSection('Rehber Tüyosu');
  const foodLines = sections.get('Yakında Ne Yenir?');
  const food = foodLines?.length ? readSection('Yakında Ne Yenir?') : undefined;
  return {
    duration,
    duration_note: explicitDurationNote || durationNote || durationText.slice(durationMatch[0].length).trim(),
    tag: knownCategory?.tag ?? normalizeTag(category),
    best_time: bestTime,
    intro,
    story: guideStoryBody(detailedStory || storyParagraphs.join('\n\n')),
    highlights: details,
    local_tip: tip,
    ...(food !== undefined ? { must_eat_nearby: food } : {}),
    sources: [...sources.values()],
    mode: 'fast',
    modelUsed: 'İçe aktarıldı',
    elapsedMs: undefined,
  };
}
