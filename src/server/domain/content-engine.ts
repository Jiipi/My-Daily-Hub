import type { Env } from '../env';
import type { HubDatabase } from '../db/sqlite-adapter';
import type {
  ContentBridgeIdea,
  ContentSourceType,
  ProfileDna,
  YoutubeChannelItem,
  YoutubePainSignal
} from '../../shared/types';
import { getCityConfig } from '../../shared/city';
import { getVnDateParts } from '../../shared/date-vn';
import {
  buildSanitizedContentBridgePrompt,
  buildSanitizedYoutubeHookPrompt,
  extractPublicYoutubeInfo,
  scrubSensitiveText
} from '../privacy/airlock';
import { analyzeYoutubeVideoHooks, generateContentBridgeOutput } from '../ai/client';
import { loadActiveLearnedRulesByDomain } from './memory-engine';

function decodeXmlEntities(str: string): string {
  const withoutCdata = str.replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/i, '$1');
  return withoutCdata
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    });
}

export function parseYoutubeAtomFeed(xml: string, fallbackChannelTitle: string): Array<{
  videoId: string;
  videoTitle: string;
  videoUrl: string;
  channelTitle: string;
  publishedAt: string;
}> {
  const entries: Array<{
    videoId: string;
    videoTitle: string;
    videoUrl: string;
    channelTitle: string;
    publishedAt: string;
  }> = [];

  const authorMatch = xml.match(/<author>\s*<name>([\s\S]*?)<\/name>/);
  const feedAuthor = authorMatch ? decodeXmlEntities(authorMatch[1].trim()) : fallbackChannelTitle;

  const entryRegex = /<entry>([\s\S]*?)<\/entry>/g;
  let match: RegExpExecArray | null;
  while ((match = entryRegex.exec(xml)) !== null && entries.length < 4) {
    const block = match[1];
    const vidMatch = block.match(/<yt:videoId>([A-Za-z0-9_-]{11})<\/yt:videoId>/);
    const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/);
    const pubMatch = block.match(/<published>([\s\S]*?)<\/published>/);

    if (vidMatch && titleMatch) {
      const videoId = vidMatch[1];
      entries.push({
        videoId,
        videoTitle: decodeXmlEntities(titleMatch[1].trim()).slice(0, 160),
        videoUrl: `https://www.youtube.com/watch?v=${videoId}`,
        channelTitle: feedAuthor,
        publishedAt: pubMatch ? pubMatch[1].trim() : new Date().toISOString()
      });
    }
  }
  return entries;
}

async function fetchTopQuestionComment(
  videoId: string,
  youtubeApiKey: string | undefined
): Promise<string | null> {
  const key = youtubeApiKey?.trim();
  if (!key) return null;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    const url =
      `https://www.googleapis.com/youtube/v3/commentThreads?part=snippet` +
      `&videoId=${encodeURIComponent(videoId)}&maxResults=15&order=relevance&textFormat=plainText&key=${encodeURIComponent(key)}`;
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);

    if (!res.ok) return null;
    const data = (await res.json()) as {
      items?: Array<{
        snippet?: { topLevelComment?: { snippet?: { textDisplay?: string } } };
      }>;
    };

    for (const item of data.items ?? []) {
      const text = item.snippet?.topLevelComment?.snippet?.textDisplay?.trim() ?? '';
      if (
        text.length >= 15 &&
        text.length <= 240 &&
        /\?|làm sao|cách nào|có nên|tư vấn|bị lỗi|how|why|worth/i.test(text)
      ) {
        return scrubSensitiveText(text).slice(0, 240);
      }
    }
    return null;
  } catch {
    return null;
  }
}

export async function syncYoutubeRssSignals(env: Env): Promise<{ syncedVideos: number }> {
  const { results: channels } = await env.DB.prepare(
    `SELECT id, channel_id, channel_title, etag
     FROM youtube_channels
     ORDER BY COALESCE(last_synced_at, '') ASC
     LIMIT 8`
  ).all<{ id: string; channel_id: string; channel_title: string; etag: string | null }>();

  let syncedVideos = 0;
  const nowIso = new Date().toISOString();

  for (const ch of channels) {
    let nextEtag = ch.etag;
    try {
      const feedUrl = `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(ch.channel_id)}`;
      const headers: Record<string, string> = {};
      if (ch.etag) headers['If-None-Match'] = ch.etag;

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      const res = await fetch(feedUrl, { headers, signal: controller.signal });
      clearTimeout(timer);

      if (res.ok) {
        const xml = await res.text();
        const parsedEntries = parseYoutubeAtomFeed(xml, ch.channel_title);
        nextEtag = res.headers.get('etag') ?? ch.etag;

        for (const entry of parsedEntries.slice(0, 2)) {
          const existingSig = await env.DB.prepare(
            `SELECT id, pain_question FROM youtube_pain_signals WHERE video_id = ?`
          )
            .bind(entry.videoId)
            .first<{ id: string; pain_question: string | null }>();

          const isNewVideo = !existingSig;
          const question = existingSig?.pain_question
            ? existingSig.pain_question
            : await fetchTopQuestionComment(entry.videoId, env.YOUTUBE_API_KEY);

          await env.DB.prepare(
            `INSERT INTO youtube_pain_signals
             (id, video_id, video_title, video_url, channel_title, published_at, pain_question, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(video_id) DO UPDATE SET
               video_title = excluded.video_title,
               pain_question = COALESCE(excluded.pain_question, youtube_pain_signals.pain_question)`
          )
            .bind(
              `ytsig-${entry.videoId}`,
              entry.videoId,
              entry.videoTitle,
              entry.videoUrl,
              entry.channelTitle,
              entry.publishedAt,
              // Không tự bịa câu hỏi khán giả khi chưa cấu hình YouTube API key
              question ?? null,
              nowIso
            )
            .run();
          if (isNewVideo) {
            syncedVideos++;
          }
        }
      }
    } catch {
      // Bỏ qua lỗi mạng từng kênh nhưng vẫn cập nhật last_synced_at bên dưới để xoay vòng công bằng
    } finally {
      await env.DB.prepare(
        `UPDATE youtube_channels SET etag = ?, last_synced_at = ? WHERE id = ?`
      )
        .bind(nextEtag, nowIso, ch.id)
        .run();
    }
  }

  return { syncedVideos };
}

export async function analyzeAndSaveYoutubeVideo(
  env: Env,
  dna: ProfileDna,
  input: { videoUrl: string; videoTitle?: string; estimatedMinutes?: number }
): Promise<YoutubePainSignal> {
  const pub = extractPublicYoutubeInfo(input.videoUrl);
  if (!pub) {
    throw new Error('INVALID_PUBLIC_YOUTUBE_URL');
  }

  const existing = await env.DB.prepare(
    `SELECT video_title, channel_title, published_at, pain_question
     FROM youtube_pain_signals WHERE video_id = ?`
  )
    .bind(pub.videoId)
    .first<{
      video_title: string;
      channel_title: string;
      published_at: string;
      pain_question: string | null;
    }>();

  const resolvedTitle = scrubSensitiveText(
    input.videoTitle?.trim() || existing?.video_title || `YouTube Video (${pub.videoId})`
  ).slice(0, 160);

  const prompt = buildSanitizedYoutubeHookPrompt({
    videoTitle: resolvedTitle,
    dna
  });

  const analysis = await analyzeYoutubeVideoHooks(
    env,
    prompt,
    pub.canonicalUrl,
    input.estimatedMinutes ?? 10,
    resolvedTitle,
    dna.aiModels.deepModel
  );

  const nowIso = new Date().toISOString();
  const id = `ytsig-${pub.videoId}`;
  const channelTitle = existing?.channel_title || 'YouTube Public Video';
  const publishedAt = existing?.published_at || nowIso;
  const painQuestion = existing?.pain_question || analysis.audiencePainExtracted;

  await env.DB.prepare(
    `INSERT INTO youtube_pain_signals
     (id, video_id, video_title, video_url, channel_title, published_at, pain_question, hook_analysis_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(video_id) DO UPDATE SET
       video_title = excluded.video_title,
       pain_question = excluded.pain_question,
       hook_analysis_json = excluded.hook_analysis_json`
  )
    .bind(
      id,
      pub.videoId,
      resolvedTitle,
      pub.canonicalUrl,
      channelTitle,
      publishedAt,
      painQuestion,
      JSON.stringify(analysis),
      nowIso
    )
    .run();

  return {
    id,
    videoId: pub.videoId,
    videoTitle: resolvedTitle,
    videoUrl: pub.canonicalUrl,
    channelTitle,
    publishedAt,
    painQuestion,
    hookAnalysis: analysis
  };
}

export async function createLifeToContentIdea(
  env: Env,
  dna: ProfileDna,
  input: {
    sourceType: ContentSourceType;
    sourceRefId?: string | null;
    sourceSummary: string;
    pillarIndex?: 0 | 1 | 2;
  }
): Promise<ContentBridgeIdea> {
  const { dateVn } = getVnDateParts();
  const autoPillarIdx =
    input.pillarIndex ??
    (input.sourceType === 'maintenance' || input.sourceType === 'cooling_item'
      ? 1
      : input.sourceType === 'game'
        ? 2
        : 0);
  const selectedPillar = dna.contentDna.pillars[autoPillarIdx] || dna.contentDna.pillars[0];

  // Lưu và xuất bản tóm tắt đã qua bộ lọc ẩn danh để an toàn tuyệt đối khi chép sang Gemini Notebook
  const cleanSummary = scrubSensitiveText(input.sourceSummary).slice(0, 240);
  const contentRules = await loadActiveLearnedRulesByDomain(env.DB, ['content', 'general'], 6);

  const prompt = buildSanitizedContentBridgePrompt({
    sourceType: input.sourceType,
    sourceSummary: cleanSummary,
    dna,
    selectedPillar,
    learnedRules: contentRules.map((r) => r.ruleText)
  });

  const cityName = getCityConfig(dna.climatePrefs.city).name;
  const generated = await generateContentBridgeOutput(
    env,
    prompt,
    {
      sourceType: input.sourceType,
      cleanSummary,
      pillar: selectedPillar,
      cityName
    },
    dna.aiModels.fastModel
  );

  const id = `idea-${crypto.randomUUID().slice(0, 8)}`;
  const nowIso = new Date().toISOString();

  await env.DB.prepare(
    `INSERT INTO content_bridge_ideas
     (id, date_vn, source_type, source_ref_id, source_summary, pillar, hooks_json, outline_json, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?)`
  )
    .bind(
      id,
      dateVn,
      input.sourceType,
      input.sourceRefId || null,
      cleanSummary,
      selectedPillar,
      JSON.stringify(generated.hooks3s),
      JSON.stringify(generated.outline3Points),
      nowIso
    )
    .run();

  return {
    id,
    dateVn,
    sourceType: input.sourceType,
    sourceRefId: input.sourceRefId || null,
    sourceSummary: cleanSummary,
    pillar: selectedPillar,
    hooks3s: generated.hooks3s,
    outline3Points: generated.outline3Points,
    status: 'draft',
    createdAt: nowIso
  };
}

export async function loadContentWorkspaceData(db: HubDatabase): Promise<{
  channels: YoutubeChannelItem[];
  signals: YoutubePainSignal[];
  ideas: ContentBridgeIdea[];
}> {
  const [chRows, sigRows, ideaRows] = await Promise.all([
    db
      .prepare(
        `SELECT id, channel_id, channel_title, niche_tag, last_synced_at
         FROM youtube_channels ORDER BY created_at DESC LIMIT 20`
      )
      .all<{
        id: string;
        channel_id: string;
        channel_title: string;
        niche_tag: string;
        last_synced_at: string | null;
      }>(),
    db
      .prepare(
        `SELECT id, video_id, video_title, video_url, channel_title, published_at, pain_question, hook_analysis_json
         FROM youtube_pain_signals ORDER BY published_at DESC LIMIT 50`
      )
      .all<{
        id: string;
        video_id: string;
        video_title: string;
        video_url: string;
        channel_title: string;
        published_at: string;
        pain_question: string | null;
        hook_analysis_json: string | null;
      }>(),
    db
      .prepare(
        `SELECT id, date_vn, source_type, source_ref_id, source_summary, pillar, hooks_json, outline_json, status, created_at
         FROM content_bridge_ideas
         WHERE status != 'archived'
         ORDER BY created_at DESC LIMIT 50`
      )
      .all<{
        id: string;
        date_vn: string;
        source_type: ContentSourceType;
        source_ref_id: string | null;
        source_summary: string;
        pillar: string;
        hooks_json: string;
        outline_json: string;
        status: 'draft' | 'copied_to_studio' | 'archived';
        created_at: string;
      }>()
  ]);

  return {
    channels: chRows.results.map((c) => ({
      id: c.id,
      channelId: c.channel_id,
      channelTitle: c.channel_title,
      nicheTag: c.niche_tag,
      lastSyncedAt: c.last_synced_at
    })),
    signals: sigRows.results.map((s) => ({
      id: s.id,
      videoId: s.video_id,
      videoTitle: s.video_title,
      videoUrl: s.video_url,
      channelTitle: s.channel_title,
      publishedAt: s.published_at,
      painQuestion: s.pain_question,
      hookAnalysis: s.hook_analysis_json ? JSON.parse(s.hook_analysis_json) : null
    })),
    ideas: ideaRows.results.map((i) => ({
      id: i.id,
      dateVn: i.date_vn,
      sourceType: i.source_type,
      sourceRefId: i.source_ref_id,
      sourceSummary: i.source_summary,
      pillar: i.pillar,
      hooks3s: JSON.parse(i.hooks_json),
      outline3Points: JSON.parse(i.outline_json),
      status: i.status,
      createdAt: i.created_at
    }))
  };
}

export async function seedStarterContentSignals(
  env: Env,
  dna: ProfileDna
): Promise<void> {
  const nowIso = new Date().toISOString();
  const { dateVn } = getVnDateParts();
  const cityName = getCityConfig(dna.climatePrefs.city).name;
  await env.DB.batch([
    env.DB.prepare(
      `INSERT OR IGNORE INTO youtube_channels (id, channel_id, channel_title, niche_tag, created_at)
       VALUES ('ytch-1', 'UCXuqSBlHAE6Xw-yeJA0Tunw', 'Linus Tech Tips (Mẫu Tech)', 'công nghệ', ?)`
    ).bind(nowIso),
    env.DB.prepare(
      `INSERT OR IGNORE INTO youtube_channels (id, channel_id, channel_title, niche_tag, created_at)
       VALUES ('ytch-2', 'UCBJycsmduvYEL83R_U4JriQ', 'MKBHD (Mẫu Góc nhìn)', 'công nghệ', ?)`
    ).bind(nowIso),
    env.DB.prepare(
      `INSERT OR IGNORE INTO youtube_pain_signals
       (id, video_id, video_title, video_url, channel_title, published_at, pain_question, created_at)
       VALUES ('ytsig-dQw4w9WgXcQ', 'dQw4w9WgXcQ', ?, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'Kênh Mẫu Đời Sống & Tech', ?, ?, ?)`
    ).bind(
      `Setup góc làm việc tối giản chịu ẩm mùa mưa tại ${cityName}`,
      nowIso,
      `Bình luận hỏi nhiều: "Ở ${cityName} mùa mưa ẩm cao thì dùng máy hút ẩm bao nhiêu lít và kê đồ điện tử sao không mốc?"`,
      nowIso
    ),
    env.DB.prepare(
      `INSERT OR IGNORE INTO youtube_pain_signals
       (id, video_id, video_title, video_url, channel_title, published_at, pain_question, created_at)
       VALUES ('ytsig-jNQXAC9IVRw', 'jNQXAC9IVRw', '3 thói quen quản lý công việc cá nhân không bị ngợp vì Notion phức tạp', 'https://www.youtube.com/watch?v=jNQXAC9IVRw', 'Kênh Mẫu Năng Suất Thực Dụng', ?, 'Bình luận hỏi nhiều: "Làm sao duy trì danh sách việc mỗi sáng dưới 5 phút mà không bỏ cuộc sau 2 tuần?"', ?)`
    ).bind(nowIso, nowIso)
  ]);

  const existingTodayIdea = await env.DB.prepare(
    `SELECT id FROM content_bridge_ideas WHERE date_vn = ? AND status != 'archived' LIMIT 1`
  )
    .bind(dateVn)
    .first();

  if (!existingTodayIdea) {
    await createLifeToContentIdea(env, dna, {
      sourceType: 'outfit',
      sourceSummary:
        `Cách mình xoay vòng 25 món đồ gọn nhẹ theo thời tiết mưa nắng thất thường tại ${cityName}`
    });
  }
}
