/**
 * Quét gợi ý tìm kiếm thực tế của khán giả Việt Nam qua YouTube Suggest ngay trên trình duyệt
 * (dùng IP dân cư của người dùng tại Đà Nẵng để không bị Google chặn IP máy chủ đám mây).
 */

export interface YoutubeSuggestResult {
  items: string[];
  isFallback: boolean;
}

export async function fetchYoutubeSearchSuggestionsVi(query: string): Promise<YoutubeSuggestResult> {
  const clean = query.trim().slice(0, 100);
  if (!clean) return { items: [], isFallback: false };

  const fallback = [
    `${clean} thực tế sau 6 tháng`,
    `${clean} có đáng mua không`,
    `${clean} cho người mới bắt đầu`,
    `sai lầm khi chọn ${clean}`,
    `${clean} tiết kiệm chi phí`
  ];

  return new Promise<YoutubeSuggestResult>((resolve) => {
    const callbackName = `__ytSuggestCb_${Math.random().toString(36).slice(2, 9)}`;
    const script = document.createElement('script');
    script.referrerPolicy = 'no-referrer';
    let settled = false;

    const win = window as unknown as Record<string, unknown>;

    const removeCallbackLater = () => {
      // Giữ hàm rỗng an toàn thêm 30s phòng trường hợp mạng 4G trả kết quả trễ sau mốc timeout
      win[callbackName] = () => {
        delete win[callbackName];
      };
      setTimeout(() => {
        delete win[callbackName];
      }, 30_000);
      script.remove();
    };

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      removeCallbackLater();
      resolve({ items: fallback, isFallback: true });
    }, 2500);

    win[callbackName] = (data: unknown) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      delete win[callbackName];
      script.remove();

      if (Array.isArray(data) && Array.isArray(data[1])) {
        const list = (data[1] as unknown[])
          .map((entry) => (Array.isArray(entry) ? String(entry[0] ?? '') : String(entry ?? '')))
          .filter(Boolean)
          .slice(0, 8);
        if (list.length > 0) {
          resolve({ items: list, isFallback: false });
          return;
        }
      }
      resolve({ items: fallback, isFallback: true });
    };

    script.onerror = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      delete win[callbackName];
      script.remove();
      resolve({ items: fallback, isFallback: true });
    };

    script.src =
      `https://suggestqueries.google.com/complete/search?client=youtube&ds=yt&hl=vi&gl=vn` +
      `&q=${encodeURIComponent(clean)}&callback=${encodeURIComponent(callbackName)}`;
    document.head.appendChild(script);
  });
}

export function formatIdeaForGeminiNotebook(params: {
  sourceSummary: string;
  pillar: string;
  hooks3s: [string, string, string];
  outline3Points: [string, string, string];
}): string {
  return [
    `# Dàn Ý Sản Xuất Video (Đẩy sang Gemini Notebook / Google Flow)`,
    `- Trụ cột nội dung: ${params.pillar}`,
    `- Chất liệu gốc từ đời sống thật: ${params.sourceSummary}`,
    ``,
    `## 3 Phương Án Mở Bài 3 Giây Đầu`,
    `1. ${params.hooks3s[0]}`,
    `2. ${params.hooks3s[1]}`,
    `3. ${params.hooks3s[2]}`,
    ``,
    `## Khung Triển Khai 3 Ý Chính`,
    `- Ý 1: ${params.outline3Points[0]}`,
    `- Ý 2: ${params.outline3Points[1]}`,
    `- Ý 3: ${params.outline3Points[2]}`
  ].join('\n');
}
