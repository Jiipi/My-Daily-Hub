/**
 * Module DUY NHẤT trong hệ thống được phép import @google/genai.
 * Chấp nhận duy nhất SanitizedPrompt từ Privacy Airlock và tự động lùi về xử lý cục bộ
 * khi chưa cấu hình GEMINI_API_KEY hoặc khi đụng giới hạn 429 trên Free Tier.
 */

import { GoogleGenAI, MediaProcessing } from '@google/genai';
import type { Env } from '../env';
import type { SanitizedPrompt } from '../privacy/airlock';
import type {
  ContentSourceType,
  LearnedRuleDomain,
  WardrobeCategory,
  YoutubeHookAnalysis
} from '../../shared/types';

export interface AutoTagResult {
  name: string;
  category: WardrobeCategory;
  colorPrimary: string;
  material: string;
  warmthLevel: number;
  waterSafe: boolean;
  hemClearance: 'high' | 'normal' | 'floor_drag';
  formality: number;
  usedLiveAi: boolean;
}

export async function generateSanitizedBriefingLine(
  env: Env,
  prompt: SanitizedPrompt,
  modelId: string
): Promise<{ headline: string; usedLiveAi: boolean } | null> {
  const apiKey = env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;

  try {
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: modelId || 'gemini-3.5-flash-lite',
      contents: prompt.userText,
      config: {
        systemInstruction: prompt.systemInstruction,
        temperature: 0.3,
        maxOutputTokens: 120
      }
    });
    const text = response.text?.trim();
    if (!text) return null;
    return { headline: text.replace(/^["']|["']$/g, ''), usedLiveAi: true };
  } catch {
    return null;
  }
}

export async function autoTagWardrobeImage(
  env: Env,
  prompt: SanitizedPrompt,
  webpBytes: Uint8Array,
  fallbackMeta: { hintName?: string; dominantColor?: string; categoryHint?: WardrobeCategory },
  modelId: string
): Promise<AutoTagResult> {
  const apiKey = env.GEMINI_API_KEY?.trim();
  if (apiKey && webpBytes.byteLength > 0) {
    try {
      const ai = new GoogleGenAI({ apiKey });
      let binary = '';
      for (let i = 0; i < webpBytes.byteLength; i++) {
        binary += String.fromCharCode(webpBytes[i]);
      }
      const base64Data = btoa(binary);

      const response = await ai.models.generateContent({
        model: modelId || 'gemini-3.5-flash-lite',
        contents: [
          {
            role: 'user',
            parts: [
              { text: prompt.userText },
              { inlineData: { mimeType: 'image/webp', data: base64Data } }
            ]
          }
        ],
        config: {
          systemInstruction: prompt.systemInstruction,
          responseMimeType: 'application/json',
          temperature: 0.2
        }
      });

      const rawJson = response.text?.trim();
      if (rawJson) {
        const parsed = JSON.parse(rawJson) as Partial<AutoTagResult>;
        const validCategories: WardrobeCategory[] = [
          'top',
          'bottom',
          'outerwear',
          'shoes',
          'onepiece',
          'accessory'
        ];
        const category = validCategories.includes(parsed.category as WardrobeCategory)
          ? (parsed.category as WardrobeCategory)
          : fallbackMeta.categoryHint ?? 'top';

        return {
          name: String(parsed.name || fallbackMeta.hintName || 'Món đồ mới').slice(0, 60),
          category,
          colorPrimary: String(parsed.colorPrimary || fallbackMeta.dominantColor || 'Trung tính').slice(0, 30),
          material: String(parsed.material || 'cotton').toLowerCase().slice(0, 24),
          warmthLevel: Math.min(5, Math.max(1, Number(parsed.warmthLevel) || 2)),
          waterSafe: Boolean(parsed.waterSafe),
          hemClearance:
            parsed.hemClearance === 'high' || parsed.hemClearance === 'floor_drag'
              ? parsed.hemClearance
              : 'normal',
          formality: Math.min(5, Math.max(1, Number(parsed.formality) || 3)),
          usedLiveAi: true
        };
      }
    } catch {
      // Lùi về nhận diện giả lập thông minh phía dưới
    }
  }

  return inferLocalAutoTag(fallbackMeta);
}

export function inferLocalAutoTag(meta: {
  hintName?: string;
  dominantColor?: string;
  categoryHint?: WardrobeCategory;
}): AutoTagResult {
  const hint = (meta.hintName || '').toLowerCase();
  const color = meta.dominantColor || 'Đen / Trung tính';

  let category: WardrobeCategory = meta.categoryHint ?? 'top';
  let material = 'cotton';
  let warmthLevel = 2;
  let waterSafe = false;
  let hemClearance: 'high' | 'normal' | 'floor_drag' = 'normal';
  let formality = 3;

  if (/quần|short|jean|chino|kaki|trouser/.test(hint)) {
    category = 'bottom';
    if (/short|đùi|ngố/.test(hint)) {
      hemClearance = 'high';
      warmthLevel = 1;
      waterSafe = true;
      formality = 2;
    } else if (/ống rộng|suông dài|baggy/.test(hint)) {
      hemClearance = 'floor_drag';
    }
  } else if (/khoác|jacket|cardigan|hoodie|blazer|gió/.test(hint)) {
    category = 'outerwear';
    warmthLevel = 3;
    if (/gió|mưa|trượt nước|gore/.test(hint)) {
      material = 'waterproof';
      waterSafe = true;
    }
  } else if (/giày|dép|sandal|sneaker|boot|loafer/.test(hint)) {
    category = 'shoes';
    if (/da lộn|suede/.test(hint)) {
      material = 'suede';
      waterSafe = false;
    } else if (/sandal|dép|nhựa|chống nước|crocs/.test(hint)) {
      material = 'waterproof';
      waterSafe = true;
      hemClearance = 'high';
      formality = 2;
    } else {
      material = 'synthetic';
    }
  }

  if (/linen|đũi/.test(hint)) {
    material = 'linen';
    warmthLevel = 1;
  } else if (/sơ mi|polo/.test(hint)) {
    formality = 4;
  }

  return {
    name: meta.hintName?.trim() || `Trang phục ${color}`,
    category,
    colorPrimary: color,
    material,
    warmthLevel,
    waterSafe,
    hemClearance,
    formality,
    usedLiveAi: false
  };
}

export async function generateContentBridgeOutput(
  env: Env,
  prompt: SanitizedPrompt,
  fallbackCtx: {
    sourceType: ContentSourceType;
    cleanSummary: string;
    pillar: string;
    cityName?: string;
  },
  modelId: string
): Promise<{
  hooks3s: [string, string, string];
  outline3Points: [string, string, string];
  usedLiveAi: boolean;
}> {
  const apiKey = env.GEMINI_API_KEY?.trim();
  if (apiKey) {
    try {
      const ai = new GoogleGenAI({ apiKey });
      const response = await ai.models.generateContent({
        model: modelId || 'gemini-3.5-flash-lite',
        contents: prompt.userText,
        config: {
          systemInstruction: prompt.systemInstruction,
          responseMimeType: 'application/json',
          temperature: 0.5
        }
      });

      const raw = response.text?.trim();
      if (raw) {
        const parsed = JSON.parse(raw) as {
          hooks3s?: string[];
          outline3Points?: string[];
        };
        if (
          Array.isArray(parsed.hooks3s) &&
          parsed.hooks3s.length >= 3 &&
          Array.isArray(parsed.outline3Points) &&
          parsed.outline3Points.length >= 3
        ) {
          return {
            hooks3s: [
              String(parsed.hooks3s[0]).slice(0, 180),
              String(parsed.hooks3s[1]).slice(0, 180),
              String(parsed.hooks3s[2]).slice(0, 180)
            ],
            outline3Points: [
              String(parsed.outline3Points[0]).slice(0, 220),
              String(parsed.outline3Points[1]).slice(0, 220),
              String(parsed.outline3Points[2]).slice(0, 220)
            ],
            usedLiveAi: true
          };
        }
      }
    } catch {
      // Lùi về bộ sinh dàn ý giả lập theo ngữ cảnh phía dưới
    }
  }

  const s = fallbackCtx.cleanSummary;
  const cityName = fallbackCtx.cityName || 'Đà Nẵng';
  if (fallbackCtx.sourceType === 'outfit') {
    return {
      hooks3s: [
        `Sống ở ${cityName} mới hiểu vì sao hôm nay mình dẹp hết đồ đẹp sang một bên để chọn đúng bộ này (${s}).`,
        `Đừng mua thêm quần áo mới trước khi bạn áp dụng thử quy tắc lọc thời tiết 5 giây mỗi sáng này.`,
        `Một thay đổi nhỏ trong cách chọn đồ đi xe máy sáng nay giúp mình đỡ mệt hơn hẳn suốt 8 tiếng làm việc.`
      ],
      outline3Points: [
        `Bối cảnh thật sáng nay tại ${cityName}: độ ẩm/mưa nắng thực tế và lý do loại bỏ các món kỵ thời tiết.`,
        `Trải nghiệm thực tế khi mặc (${s}) di chuyển & làm việc — điểm ăn tiền nằm ở chất liệu chứ không phải giá tiền.`,
        `Bài học rút gọn cho tủ đồ tinh gọn 20–30 món: mặc đúng ngữ cảnh thay vì mua theo mốt.`
      ],
      usedLiveAi: false
    };
  }

  if (fallbackCtx.sourceType === 'cooling_item') {
    return {
      hooks3s: [
        `Mình suýt bấm thanh toán món đồ này lúc nửa đêm (${s}), nhưng quy tắc chờ nguội đã cứu ví mình thế nào?`,
        `Lý do thật sự khiến chúng ta hay hối hận sau đợt sale — thử nghiệm thực tế từ Kho Làm Nguội của mình.`,
        `Sau khi ngâm món này qua bộ đếm ngược, đây là câu trả lời thật lòng: đáng xuống tiền hay chỉ là FOMO?`
      ],
      outline3Points: [
        `Khoảnh khắc suýt chốt đơn cảm tính với (${s}) và cách đẩy vào Kho Làm Nguội chỉ trong 5 giây.`,
        `Đối chiếu nhu cầu thực tế sau khi cơn hưng phấn ban đầu hạ nhiệt.`,
        `Nguyên tắc phân tầng chi tiêu cá nhân giúp giữ tiền cho những trải nghiệm/thiết bị thực sự xứng đáng.`
      ],
      usedLiveAi: false
    };
  }

  if (fallbackCtx.sourceType === 'game') {
    return {
      hooks3s: [
        `Đợi đúng lúc tựa game này chạm đáy lịch sử giá Việt Nam (${s}) mới mua — cảm giác tiết kiệm tiền thật nó đã thế nào!`,
        `Cách mình săn đúng đáy giá Steam VND tự động mà không cần thức canh từng đợt sale lớn.`,
        `Tối rảnh sau giờ làm tại ${cityName}: tựa game (${s}) có thực sự xứng đáng với quỹ thời gian ít ỏi không?`
      ],
      outline3Points: [
        `Mức giá đáy lịch sử VND vừa bắt được của (${s}) so với mặt bằng sale thông thường.`,
        `Cảm nhận nhanh 60 phút đầu trải nghiệm dưới góc nhìn người đi làm bận rộn.`,
        `Mẹo giữ danh sách chờ gọn nhẹ để mua game nào là thực sự chơi trọn vẹn game đó.`
      ],
      usedLiveAi: false
    };
  }

  return {
    hooks3s: [
      `Một chi tiết rất thật trong công việc hôm nay của mình (${s}) mà ít ai nói thẳng trên mạng.`,
      `Thay vì ôm đồm 10 việc một lúc, đây là kết quả khi mình khóa cứng trần 3 việc trọng tâm: ${s}.`,
      `Ghi chép thật từ góc làm việc tại ${cityName} hôm nay: điều mình vừa nhận ra khi xử lý (${s}).`
    ],
    outline3Points: [
      `Vấn đề thực tế gặp phải hôm nay xoay quanh (${s}) gắn với trụ cột "${fallbackCtx.pillar}".`,
      `Cách mình gỡ nút thắt từng bước bằng công cụ tối giản, không màu mè.`,
      `Đúc kết 1 hành động cụ thể người xem có thể áp dụng ngay ngày mai.`
    ],
    usedLiveAi: false
  };
}

export async function analyzeYoutubeVideoHooks(
  env: Env,
  prompt: SanitizedPrompt,
  canonicalYoutubeUrl: string,
  estimatedMinutes: number,
  fallbackTitle: string,
  modelId: string
): Promise<YoutubeHookAnalysis> {
  const apiKey = env.GEMINI_API_KEY?.trim();
  const useAgentic = estimatedMinutes >= 5;

  if (apiKey) {
    try {
      const ai = new GoogleGenAI({ apiKey });
      const response = await ai.models.generateContent({
        model: modelId || 'gemini-3.8-flash',
        contents: [
          {
            role: 'user',
            parts: [
              {
                fileData: {
                  fileUri: canonicalYoutubeUrl,
                  mimeType: 'video/mp4'
                },
                ...(useAgentic ? { mediaProcessing: MediaProcessing.AGENTIC } : {})
              },
              { text: prompt.userText }
            ]
          }
        ],
        config: {
          systemInstruction: prompt.systemInstruction,
          responseMimeType: 'application/json',
          temperature: 0.3
        }
      });

      const raw = response.text?.trim();
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<YoutubeHookAnalysis>;
        if (parsed.openingHook3s && Array.isArray(parsed.retentionStructure)) {
          return {
            openingHook3s: String(parsed.openingHook3s).slice(0, 220),
            retentionStructure: parsed.retentionStructure.slice(0, 3).map((s) => String(s).slice(0, 200)),
            audiencePainExtracted: String(parsed.audiencePainExtracted || 'Nhu cầu tối ưu thực tế').slice(0, 220),
            personalAdaptationAngle: String(
              parsed.personalAdaptationAngle || 'Liên hệ trải nghiệm thực tế của chính bạn'
            ).slice(0, 240),
            usedAgenticMode: useAgentic,
            isSample: false
          };
        }
      }
    } catch {
      // Lùi về bản phân tích mẫu có cấu trúc khi chưa có API key hoặc vượt giới hạn ngày
    }
  }

  const label = fallbackTitle || canonicalYoutubeUrl;
  return {
    openingHook3s: `Mở đầu trực diện bằng kết quả/tình huống đối lập trong 3 giây đầu của "${label}", không chào hỏi rườm rà.`,
    retentionStructure: [
      '00:00–00:15: Nêu thẳng sai lầm phổ biến hoặc chi phí ẩn khiến người xem giật mình dừng lướt.',
      '00:15–02:30: Minh họa bằng ví dụ đời thực kèm con số cụ thể, đổi góc máy/hình minh họa mỗi 20–30 giây.',
      'Đoạn kết: Tóm gọn lại đúng 1 quy tắc dễ nhớ thay vì liệt kê quá nhiều lý thuyết.'
    ],
    audiencePainExtracted:
      'Người xem mệt mỏi với lời khuyên chung chung — họ cần biết chính xác cái gì dùng bền, tiết kiệm thời gian và hợp túi tiền thực tế.',
    personalAdaptationAngle:
      'Quay lại trải nghiệm thật của chính bạn (chi phí thật, điều kiện thời tiết/góc làm việc thật) rồi đẩy dàn ý này sang Gemini Notebook hoặc Google Flow.',
    usedAgenticMode: false,
    isSample: true
  };
}

export interface DistilledRuleCandidate {
  domain: LearnedRuleDomain;
  ruleText: string;
}

export async function distillLearnedRulesWithAi(
  env: Env,
  prompt: SanitizedPrompt,
  fallbackCandidates: ReadonlyArray<DistilledRuleCandidate>,
  modelId: string
): Promise<{ rules: DistilledRuleCandidate[]; usedLiveAi: boolean }> {
  const apiKey = env.GEMINI_API_KEY?.trim();
  const validDomains: LearnedRuleDomain[] = ['outfit', 'content', 'entertainment', 'general'];

  if (apiKey) {
    try {
      const ai = new GoogleGenAI({ apiKey });
      const response = await ai.models.generateContent({
        model: modelId || 'gemini-3.5-flash-lite',
        contents: prompt.userText,
        config: {
          systemInstruction: prompt.systemInstruction,
          responseMimeType: 'application/json',
          temperature: 0.25
        }
      });

      const raw = response.text?.trim();
      if (raw) {
        const parsed = JSON.parse(raw) as {
          rules?: Array<{ domain?: string; ruleText?: string }>;
        };
        if (Array.isArray(parsed.rules)) {
          const cleaned: DistilledRuleCandidate[] = [];
          for (const entry of parsed.rules.slice(0, 4)) {
            const domain = validDomains.includes(entry.domain as LearnedRuleDomain)
              ? (entry.domain as LearnedRuleDomain)
              : 'general';
            const ruleText = String(entry.ruleText ?? '').trim().slice(0, 220);
            if (ruleText.length >= 6) {
              cleaned.push({ domain, ruleText });
            }
          }
          if (cleaned.length > 0) {
            return { rules: cleaned, usedLiveAi: true };
          }
        }
      }
    } catch {
      // Lùi về bộ chưng cất quy tắc cục bộ bên dưới
    }
  }

  return {
    rules: fallbackCandidates.slice(0, 4).map((c) => ({
      domain: c.domain,
      ruleText: c.ruleText.trim().slice(0, 220)
    })),
    usedLiveAi: false
  };
}
