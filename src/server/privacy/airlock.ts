/**
 * Lớp 2 Rào chắn Quyền riêng tư (Deterministic Privacy Airlock).
 * Mọi lệnh gọi tới Gemini API Free Tier bắt buộc phải nhận đối tượng SanitizedPrompt
 * sinh từ module này để đảm bảo SĐT, email, CCCD/thẻ ngân hàng, URL riêng tư, số dư tiền chính xác,
 * địa chỉ nhà và tên cuộc họp riêng tư (private_title) không bao giờ rò rỉ ra ngoài.
 */

import type {
  CalendarCategory,
  ContentSourceType,
  DaNangClimateMode,
  FormalityLevel,
  LearnedRuleDomain,
  LocationMode,
  ProfileDna,
  SupportedCity,
  WeatherSnapshot
} from '../../shared/types';
import { getCityConfig } from '../../shared/city';

const SanitizedPromptBrand: unique symbol = Symbol('SanitizedPromptBrand');

export interface SanitizedPrompt {
  readonly [SanitizedPromptBrand]: true;
  readonly systemInstruction: string;
  readonly userText: string;
}

export interface SafeCalendarContextSlot {
  readonly timeSlot: string;
  readonly sanitizedCategory: CalendarCategory;
  readonly locationMode: LocationMode;
  readonly formality: FormalityLevel;
}

const EMAIL_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const ANY_URL_REGEX = /https?:\/\/[^\s)"'<>]+/gi;
const VN_PHONE_REGEX = /(?:\+?84|0)(?:[\s.-]*\d){8,9}\b/g;
const GROUPED_CARD_OR_ID_REGEX = /\b(?:\d[ -]?){11,18}\d\b/g;
const LONG_ID_NUMBER_REGEX = /\b\d{9,19}\b/g;
const EXACT_VND_AMOUNT_REGEX =
  /(?<![\p{L}\p{N}_])(\d{1,3}(?:[.,]\d{3}){1,3}|\d{4,12})\s*(?:₫|vnđ|vnd|đồng|đ)(?![\p{L}\p{N}_])/giu;
const VN_ADDRESS_REGEX =
  /(?:số\s+nhà|địa\s+chỉ|\b\d{1,4}[A-Za-z]?(?:\/\d{1,4})?\s+(?:đường|phố|kiệt|hẻm|nguyễn|lê|trần|phan|hoàng|hùng\s+vương|điện\s+biên\s+phủ|bạch\s+đằng|võ\s+nguyên\s+giáp|ngô\s+quyền|hải\s+phòng|lê\s+duẩn))[^\n,;.]*/gi;

function mapExactVndToCoarseTier(rawDigits: string): string {
  const num = Number(rawDigits.replace(/[.,]/g, ''));
  if (!Number.isFinite(num)) return '[MỨC_GIÁ]';
  if (num < 500_000) return '[mức dưới 500k]';
  if (num <= 2_000_000) return '[mức 500k-2tr]';
  if (num <= 10_000_000) return '[mức 2-10tr]';
  return '[mức trên 10tr]';
}

export function scrubSensitiveText(raw: string): string {
  return raw
    .replace(EMAIL_REGEX, '[EMAIL]')
    .replace(ANY_URL_REGEX, '[URL]')
    .replace(EXACT_VND_AMOUNT_REGEX, (_, amt: string) => mapExactVndToCoarseTier(amt))
    .replace(GROUPED_CARD_OR_ID_REGEX, '[ID]')
    .replace(VN_PHONE_REGEX, '[PHONE]')
    .replace(LONG_ID_NUMBER_REGEX, '[ID]')
    .replace(VN_ADDRESS_REGEX, '[ADDRESS]')
    .trim();
}

function createBrandedPrompt(systemInstruction: string, userText: string): SanitizedPrompt {
  return {
    [SanitizedPromptBrand]: true,
    systemInstruction: scrubSensitiveText(systemInstruction),
    userText: scrubSensitiveText(userText)
  };
}

export function extractPublicYoutubeInfo(
  rawUrl: string
): { videoId: string; canonicalUrl: string } | null {
  try {
    const u = new URL(rawUrl.trim());
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    let videoId = '';

    if (host === 'youtu.be') {
      videoId = u.pathname.slice(1).split('/')[0] ?? '';
    } else if (host === 'youtube.com' || host === 'm.youtube.com') {
      if (u.pathname === '/watch') {
        videoId = u.searchParams.get('v') ?? '';
      } else if (u.pathname.startsWith('/shorts/') || u.pathname.startsWith('/live/')) {
        videoId = u.pathname.split('/')[2] ?? '';
      }
    }

    if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) {
      return null;
    }

    return {
      videoId,
      canonicalUrl: `https://www.youtube.com/watch?v=${videoId}`
    };
  } catch {
    return null;
  }
}

export function buildSanitizedBriefingPrompt(input: {
  dateVn: string;
  climateMode: DaNangClimateMode;
  weather: WeatherSnapshot;
  dna: ProfileDna;
  calendarSlots: ReadonlyArray<Record<string, unknown>>;
  mitTitles: ReadonlyArray<string>;
  learnedRules: ReadonlyArray<string>;
}): SanitizedPrompt {
  const safeSlots: SafeCalendarContextSlot[] = input.calendarSlots.map((slot) => ({
    timeSlot: String(slot.timeSlot ?? ''),
    sanitizedCategory: (slot.sanitizedCategory as CalendarCategory) ?? 'general',
    locationMode: (slot.locationMode as LocationMode) ?? 'indoor',
    formality: (slot.formality as FormalityLevel) ?? 'casual'
  }));

  const safeMits = input.mitTitles.slice(0, 3).map((t) => scrubSensitiveText(t).slice(0, 120));
  const safeRules = input.learnedRules.slice(0, 15).map((r) => scrubSensitiveText(r).slice(0, 160));

  const cityCfg = getCityConfig(input.dna.climatePrefs.city);
  const systemInstruction =
    `Bạn là trợ lý điều phối buổi sáng cực gọn tại ${cityCfg.name}. Trả lời bằng tiếng Việt tự nhiên, súc tích trong đúng 1-2 câu thực dụng, không sáo rỗng.`;

  const payload = {
    dateVn: input.dateVn,
    city: cityCfg.asciiName,
    commute: input.dna.climatePrefs.commuteMode,
    heatSensitivity: input.dna.climatePrefs.heatSensitivity,
    preferWaterproofOuter: input.dna.climatePrefs.preferWaterproofOuter,
    styleArchetype: input.dna.styleDna.archetype,
    favoriteColors: input.dna.styleDna.favoriteColors.slice(0, 8),
    climateMode: input.climateMode,
    weather: {
      tempMinC: input.weather.tempMinC,
      tempMaxC: input.weather.tempMaxC,
      humidityPct: input.weather.humidityPct,
      maxRainProbPct: input.weather.maxRainProbPct,
      peakRainHours: input.weather.peakRainHours
    },
    scheduleContext: safeSlots,
    mits: safeMits,
    learnedPreferences: safeRules
  };

  return createBrandedPrompt(
    systemInstruction,
    `Tạo 1 câu tóm tắt hành động buổi sáng dưới 35 từ từ dữ liệu ẩn danh sau:\n${JSON.stringify(payload)}`
  );
}

export function buildSanitizedWardrobeTagPrompt(
  hintName?: string,
  city: SupportedCity = 'danang'
): SanitizedPrompt {
  const safeHint = hintName ? scrubSensitiveText(hintName).slice(0, 60) : '';
  const cityName = getCityConfig(city).name;
  return createBrandedPrompt(
    `Bạn là bộ phân loại trang phục cho tủ đồ khí hậu ${cityName}. Chỉ trả về JSON hợp lệ theo schema.`,
    `Phân tích ảnh món đồ trang phục đã xóa EXIF${safeHint ? ` (gợi ý tên: ${safeHint})` : ''} và trả về JSON gồm: name (tiếng Việt ngắn gọn), category (top|bottom|outerwear|shoes|onepiece|accessory), colorPrimary (tiếng Việt), material (cotton|linen|synthetic|denim|leather|suede|knit|waterproof), warmthLevel (1..5), waterSafe (boolean), hemClearance (high|normal|floor_drag), formality (1..5).`
  );
}

export function buildSanitizedContentBridgePrompt(input: {
  sourceType: ContentSourceType;
  sourceSummary: string;
  dna: ProfileDna;
  selectedPillar: string;
  learnedRules?: ReadonlyArray<string>;
}): SanitizedPrompt {
  const safeSummary = scrubSensitiveText(input.sourceSummary).slice(0, 260);
  const safePillar = scrubSensitiveText(input.selectedPillar).slice(0, 100);
  const safeTone = scrubSensitiveText(input.dna.contentDna.tone).slice(0, 140);
  const safeRules = (input.learnedRules ?? [])
    .slice(0, 8)
    .map((r) => scrubSensitiveText(r).slice(0, 160))
    .filter(Boolean);

  const rulesBlock =
    safeRules.length > 0
      ? ` Quy tắc cá nhân đã học từ lịch sử kênh (bắt buộc tôn trọng): ${safeRules.join(' ; ')}.`
      : '';

  return createBrandedPrompt(
    'Bạn là cố vấn nội dung cá nhân theo triết lý "Document, Don’t Create" (ghi lại trải nghiệm thật, tuyệt đối tránh giọng văn AI sáo rỗng). Chỉ trả về JSON hợp lệ.',
    `Từ chất liệu đời sống thật (${input.sourceType}): "${safeSummary}". Nền tảng chính: ${input.dna.contentDna.mainPlatform}. Trụ cột: "${safePillar}". Giọng điệu: "${safeTone}".${rulesBlock} Hãy trả về JSON gồm: hooks3s (mảng đúng 3 câu mở bài 3 giây đầu đánh thẳng vào sự tò mò/đồng cảm thật) và outline3Points (mảng đúng 3 ý triển khai ngắn gọn để đẩy sang Gemini Notebook / Google Flow).`
  );
}

export function buildSanitizedYoutubeHookPrompt(input: {
  videoTitle: string;
  dna: ProfileDna;
}): SanitizedPrompt {
  const safeTitle = scrubSensitiveText(input.videoTitle || 'Video tham khảo').slice(0, 140);
  const safePillars = input.dna.contentDna.pillars.map((p) => scrubSensitiveText(p).slice(0, 80));
  const cityName = getCityConfig(input.dna.climatePrefs.city).name;

  return createBrandedPrompt(
    'Bạn là chuyên gia mổ xẻ cấu trúc giữ chân khán giả (Hook & Retention) trên YouTube. Chỉ trả về JSON hợp lệ bằng tiếng Việt.',
    `Phân tích video công khai "${safeTitle}" và đối chiếu với 3 trụ cột kênh cá nhân (${safePillars.join(' | ')}). Trả về JSON gồm: openingHook3s (cách video mở bài trong 3-5 giây đầu), retentionStructure (mảng 3 nhịp chuyển giữ chân người xem), audiencePainExtracted (nỗi đau/câu hỏi cốt lõi của khán giả), personalAdaptationAngle (1 góc nhìn đời thật tại ${cityName} để làm lại theo chất riêng).`
  );
}

export function buildSanitizedRuleDistillationPrompt(input: {
  feedbackSummary: ReadonlyArray<{
    domain: string;
    vote: number;
    reasonTag: string | null;
    count: number;
    sampleNote?: string;
  }>;
  retroLessons: ReadonlyArray<{
    platform: string;
    ctrPct: number;
    retention30sPct: number;
    lessonLearned: string;
  }>;
  existingActiveRules: ReadonlyArray<{ domain: LearnedRuleDomain; ruleText: string }>;
}): SanitizedPrompt {
  const safeFeedback = input.feedbackSummary.slice(0, 20).map((f) => ({
    domain: f.domain,
    vote: f.vote,
    reasonTag: f.reasonTag,
    count: f.count,
    sampleNote: f.sampleNote ? scrubSensitiveText(f.sampleNote).slice(0, 100) : undefined
  }));
  const safeRetros = input.retroLessons.slice(0, 8).map((r) => ({
    platform: r.platform,
    ctrPct: Math.round(r.ctrPct * 10) / 10,
    retention30sPct: Math.round(r.retention30sPct * 10) / 10,
    lesson: scrubSensitiveText(r.lessonLearned).slice(0, 140)
  }));
  const safeExisting = input.existingActiveRules.slice(0, 20).map((r) => ({
    domain: r.domain,
    rule: scrubSensitiveText(r.ruleText).slice(0, 160)
  }));

  return createBrandedPrompt(
    'Bạn là bộ chưng cất bộ nhớ cá nhân hóa Tầng 3. Nhiệm vụ: rút ra tối đa 4 quy tắc hành vi ngắn gọn (<= 160 ký tự/quy tắc), không trùng với quy tắc hiện có, viết bằng tiếng Việt thực dụng. Chỉ trả về JSON hợp lệ.',
    `Hãy chưng cất các tín hiệu phản hồi & bài học 48h sau đây thành JSON {"rules":[{"domain":"outfit|content|entertainment|general","ruleText":"..."}]} (tối đa 4 quy tắc mới chất lượng cao nhất):\n${JSON.stringify({
      feedback: safeFeedback,
      retroLessons: safeRetros,
      existingRules: safeExisting
    })}`
  );
}
