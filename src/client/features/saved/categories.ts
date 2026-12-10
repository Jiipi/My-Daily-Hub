import type { SavedLinkList } from '../../../shared/types';

/** Các thể loại gợi ý phổ biến cho link YouTube / Facebook / TikTok (chỉ tạo khi người dùng bấm chọn) */
export const SUGGESTED_SAVED_CATEGORIES = [
  'Nhạc',
  'Phim',
  'Giải trí',
  'Học & Làm',
  'Đời sống'
] as const;

/** Trả về danh sách gợi ý chưa tồn tại trong danh sách thể loại của người dùng */
export function getUnusedSuggestedCategories(lists: SavedLinkList[]): string[] {
  const existing = new Set(lists.map((l) => l.name.trim().toLowerCase()));
  return SUGGESTED_SAVED_CATEGORIES.filter((name) => !existing.has(name.toLowerCase()));
}
