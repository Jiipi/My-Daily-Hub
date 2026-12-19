import { describe, expect, it } from 'vitest';
import {
  detectShoppingPlatform,
  extractFirstUrl,
  isDownloadableVideoLink,
  parseSocialLink,
  youtubeThumbnailUrl
} from '../src/shared/link-parse';

describe('extractFirstUrl', () => {
  it('lấy link trong đoạn chữ chia sẻ và bỏ dấu câu dính cuối', () => {
    expect(extractFirstUrl('Nghe bài này nè https://youtu.be/dQw4w9WgXcQ?si=abc).')).toBe(
      'https://youtu.be/dQw4w9WgXcQ?si=abc'
    );
  });
  it('tự thêm https:// cho link thiếu scheme', () => {
    expect(extractFirstUrl('youtu.be/dQw4w9WgXcQ')).toBe('https://youtu.be/dQw4w9WgXcQ');
    expect(extractFirstUrl('xem www.tiktok.com/@a/video/7312345678901234567')).toBe(
      'https://www.tiktok.com/@a/video/7312345678901234567'
    );
  });
  it('trả null khi không có link', () => {
    expect(extractFirstUrl('không có gì')).toBeNull();
    expect(extractFirstUrl('')).toBeNull();
  });
});

describe('parseSocialLink — YouTube', () => {
  const id = 'dQw4w9WgXcQ';
  it.each([
    [`https://www.youtube.com/watch?v=${id}`, `https://www.youtube.com/watch?v=${id}`, 'video'],
    [`https://youtube.com/watch?v=${id}&list=RDdQw4w9WgXcQ&start_radio=1&pp=abc`, `https://www.youtube.com/watch?v=${id}`, 'video'],
    [`https://m.youtube.com/watch?v=${id}&feature=share`, `https://www.youtube.com/watch?v=${id}`, 'video'],
    [`https://youtu.be/${id}?si=Xy12`, `https://www.youtube.com/watch?v=${id}`, 'video'],
    [`https://youtu.be/${id}?t=42`, `https://www.youtube.com/watch?v=${id}&t=42`, 'video'],
    [`https://www.youtube.com/shorts/${id}?feature=share`, `https://www.youtube.com/shorts/${id}`, 'short'],
    [`https://www.youtube.com/live/${id}`, `https://www.youtube.com/watch?v=${id}`, 'video'],
    [`https://www.youtube.com/embed/${id}`, `https://www.youtube.com/watch?v=${id}`, 'video'],
    [`https://music.youtube.com/watch?v=${id}&si=zz`, `https://music.youtube.com/watch?v=${id}`, 'music']
  ])('%s', (input, cleanUrl, kind) => {
    const parsed = parseSocialLink(input);
    expect(parsed?.platform).toBe('youtube');
    expect(parsed?.externalId).toBe(id);
    expect(parsed?.canonicalKey).toBe(`yt:${id}`);
    expect(parsed?.cleanUrl).toBe(cleanUrl);
    expect(parsed?.kind).toBe(kind);
    expect(parsed?.needsResolve).toBe(false);
  });

  it('cùng một bài ở YouTube và YouTube Music có cùng khoá chống trùng', () => {
    expect(parseSocialLink(`https://music.youtube.com/watch?v=${id}`)?.canonicalKey).toBe(
      parseSocialLink(`https://youtu.be/${id}`)?.canonicalKey
    );
  });

  it('nhận danh sách phát', () => {
    const parsed = parseSocialLink('https://www.youtube.com/playlist?list=PLx0sYbCqOb8TBPRdmBHs5Iftvv9TPboYG');
    expect(parsed?.kind).toBe('playlist');
    expect(parsed?.canonicalKey).toBe('ytpl:PLx0sYbCqOb8TBPRdmBHs5Iftvv9TPboYG');
  });

  it('ảnh bìa YouTube dùng i.ytimg.com', () => {
    expect(youtubeThumbnailUrl(id)).toBe(`https://i.ytimg.com/vi/${id}/hqdefault.jpg`);
  });
});

describe('parseSocialLink — TikTok', () => {
  it('link video đầy đủ', () => {
    const parsed = parseSocialLink(
      'https://www.tiktok.com/@son.tung.mtp/video/7312345678901234567?is_from_webapp=1&sender_device=pc'
    );
    expect(parsed).toMatchObject({
      platform: 'tiktok',
      kind: 'video',
      externalId: '7312345678901234567',
      canonicalKey: 'tt:7312345678901234567',
      cleanUrl: 'https://www.tiktok.com/@son.tung.mtp/video/7312345678901234567',
      authorHint: '@son.tung.mtp',
      needsResolve: false
    });
  });
  it('bài ảnh (photo)', () => {
    expect(parseSocialLink('https://www.tiktok.com/@a/photo/7312345678901234568')?.kind).toBe('photo');
  });
  it('link rút gọn cần giải chuyển hướng', () => {
    const parsed = parseSocialLink('https://vt.tiktok.com/ZSabc123/');
    expect(parsed).toMatchObject({ platform: 'tiktok', needsResolve: true, canonicalKey: 'ttshort:ZSabc123' });
    expect(parseSocialLink('https://www.tiktok.com/t/ZTxyz/')?.needsResolve).toBe(true);
  });
});

describe('parseSocialLink — Facebook', () => {
  it('bỏ tham số theo dõi, giữ story_fbid', () => {
    const parsed = parseSocialLink(
      'https://m.facebook.com/story.php?story_fbid=pfbid02abc&id=1000123&mibextid=Nif5oz&rdid=xyz'
    );
    expect(parsed?.platform).toBe('facebook');
    expect(parsed?.cleanUrl).toBe('https://www.facebook.com/story.php?story_fbid=pfbid02abc&id=1000123');
    expect(parsed?.canonicalKey).toBe('fb:post:pfbid02abc');
  });
  it('reel, video, bài đăng của trang', () => {
    expect(parseSocialLink('https://www.facebook.com/reel/1234567890123456?fbclid=x')?.canonicalKey).toBe(
      'fb:reel:1234567890123456'
    );
    expect(parseSocialLink('https://www.facebook.com/watch/?v=987654321')?.canonicalKey).toBe('fb:video:987654321');
    expect(parseSocialLink('https://www.facebook.com/somepage/videos/55555555/')?.canonicalKey).toBe(
      'fb:video:55555555'
    );
    expect(
      parseSocialLink('https://www.facebook.com/somepage/posts/pfbid0xyz123?__cft__[0]=AZ&__tn__=R')?.cleanUrl
    ).toBe('https://www.facebook.com/somepage/posts/pfbid0xyz123');
  });
  it('link chia sẻ /share và fb.watch', () => {
    const share = parseSocialLink('https://www.facebook.com/share/p/1AbCdEf/?mibextid=WC7FNe');
    expect(share).toMatchObject({ kind: 'share', canonicalKey: 'fbshare:p/1AbCdEf' });
    expect(parseSocialLink('https://fb.watch/qWeRtY/')).toMatchObject({
      canonicalKey: 'fbw:qWeRtY',
      needsResolve: true
    });
  });
});

describe('parseSocialLink — Instagram, Threads, X, Reddit, Pinterest', () => {
  it('Instagram reel & post cùng code có cùng canonicalKey chống trùng', () => {
    const reel = parseSocialLink('https://www.instagram.com/reel/C8xYz123AbC/?igsh=track1');
    const post = parseSocialLink('https://www.instagram.com/nhip.vn/p/C8xYz123AbC/?utm_source=ig');
    expect(reel).toMatchObject({
      platform: 'instagram',
      kind: 'reel',
      externalId: 'C8xYz123AbC',
      canonicalKey: 'ig:C8xYz123AbC',
      cleanUrl: 'https://www.instagram.com/reel/C8xYz123AbC/',
      needsResolve: false
    });
    expect(post?.canonicalKey).toBe(reel?.canonicalKey);
    expect(post?.authorHint).toBe('@nhip.vn');
    expect(parseSocialLink('https://www.instagram.com/share/reel/BAc12345')?.needsResolve).toBe(true);
  });

  it('Threads post chuẩn hoá link và tách tác giả', () => {
    const th = parseSocialLink('https://www.threads.net/@ngochung/post/C9AbCdEfGh/?xmt=AQG');
    expect(th).toMatchObject({
      platform: 'threads',
      kind: 'post',
      externalId: 'C9AbCdEfGh',
      canonicalKey: 'th:C9AbCdEfGh',
      cleanUrl: 'https://www.threads.net/@ngochung/post/C9AbCdEfGh',
      authorHint: '@ngochung'
    });
  });

  it('X / Twitter & link rút gọn t.co', () => {
    const x = parseSocialLink('https://x.com/nhip_dev/status/1800000000000000001?s=20');
    const tw = parseSocialLink('https://twitter.com/nhip_dev/status/1800000000000000001');
    expect(x).toMatchObject({
      platform: 'x',
      externalId: '1800000000000000001',
      canonicalKey: 'x:1800000000000000001',
      cleanUrl: 'https://x.com/nhip_dev/status/1800000000000000001',
      authorHint: '@nhip_dev'
    });
    expect(tw?.canonicalKey).toBe(x?.canonicalKey);
    expect(parseSocialLink('https://t.co/AbCdEf12')?.needsResolve).toBe(true);
  });

  it('Reddit comments, redd.it & share link', () => {
    const rd = parseSocialLink('https://www.reddit.com/r/vietnam/comments/1abcde/tieu_de_bai/?utm_source=share');
    const shortRd = parseSocialLink('https://redd.it/1abcde');
    expect(rd).toMatchObject({
      platform: 'reddit',
      externalId: '1abcde',
      canonicalKey: 'rd:1abcde',
      authorHint: 'r/vietnam'
    });
    expect(shortRd?.canonicalKey).toBe('rd:1abcde');
    expect(parseSocialLink('https://www.reddit.com/r/vietnam/s/XyZ12345')?.needsResolve).toBe(true);
  });

  it('Pinterest pin & pin.it', () => {
    expect(parseSocialLink('https://www.pinterest.com/pin/123456789012345/?nic=v3')).toMatchObject({
      platform: 'pinterest',
      externalId: '123456789012345',
      canonicalKey: 'pin:123456789012345'
    });
    expect(parseSocialLink('https://pin.it/5AbCdEf')?.needsResolve).toBe(true);
  });

  it('nhận diện link có thể tải video (.mp4) và link mua sắm TMĐT', () => {
    expect(isDownloadableVideoLink(parseSocialLink('https://www.instagram.com/reel/C8xYz123AbC/'))).toBe(true);
    expect(isDownloadableVideoLink(parseSocialLink('https://www.youtube.com/playlist?list=PLx0sYbCqOb8TBPRdmBHs5Iftvv9TPboYG'))).toBe(false);
    expect(isDownloadableVideoLink(parseSocialLink('https://example.com/blog'))).toBe(false);

    expect(detectShoppingPlatform('Mua ngay https://shopee.vn/ban-phim-co-i.123.456')).toBe('Shopee');
    expect(detectShoppingPlatform('https://s.shopee.vn/abc123')).toBe('Shopee');
    expect(detectShoppingPlatform('https://www.lazada.vn/products/a-i123.html')).toBe('Lazada');
    expect(detectShoppingPlatform('https://tiki.vn/sach-hay-p123.html')).toBe('Tiki');
    expect(detectShoppingPlatform('https://shop.tiktok.com/view/product/12345')).toBe('TikTok Shop');
    expect(detectShoppingPlatform('https://youtu.be/dQw4w9WgXcQ')).toBeNull();
  });
});

describe('parseSocialLink — khác', () => {
  it('link trang web khác vẫn lưu được', () => {
    const parsed = parseSocialLink('https://example.com/bai-viet/?a=1#doan-2');
    expect(parsed?.platform).toBe('other');
    expect(parsed?.cleanUrl).toBe('https://example.com/bai-viet/?a=1');
  });
  it('chặn scheme không phải http(s) và chuỗi rác', () => {
    expect(parseSocialLink('javascript:alert(1)')).toBeNull();
    expect(parseSocialLink('ftp://youtube.com/watch?v=dQw4w9WgXcQ')).toBeNull();
    expect(parseSocialLink('abc')).toBeNull();
  });
});
