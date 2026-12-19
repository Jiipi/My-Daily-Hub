import type { TrackerDayDoc, TrackerPrefsDoc } from '../types';

export const ROADMAP_START_VN = '2026-12-08'; // Tuesday 08/12/2026
export const ROADMAP_DAYS = 90;
export const ROADMAP_WEEKS = 13;
// START is Tuesday -> Monday-first offset = 1 (Mon=0, Tue=1, ..., Sun=6)
export const ROADMAP_START_OFFSET = 1;
export const ROADMAP_BACKBONE_DEFAULT =
  'sau Tết có việc IT ở Sài Gòn, kênh vẫn lên đều mỗi tuần. Dài hạn: IT là thu nhập ổn định để theo đam mê content, và content dần có thêm chủ đề công nghệ.';

export const TRACKER_TRACKS: Record<string, string> = {
  web: 'Web',
  devops: 'DevOps',
  data: 'Data',
  ai: 'AI/ML'
};

export const TRACKER_APP_STATUSES: Record<string, string> = {
  sent: 'Đã gửi',
  reply: 'Có phản hồi',
  interview: 'Phỏng vấn',
  offer: 'Offer',
  reject: 'Rớt'
};

export const TRACKER_GOOD_STATUSES = ['reply', 'interview', 'offer'] as const;

export const TRACKER_CV_TARGETS = [0, 0, 5, 5, 5, 5, 5, 5, 0, 10, 10, 10, 10] as const;

export const TRACKER_DAY_DEFAULT: Required<Omit<TrackerDayDoc, 'type'>> = {
  wake: false,
  deep: 0,
  commit: 0,
  content: 0,
  stream: false,
  vlong: 0,
  vshort: 0,
  photo: false,
  lang: false,
  gym: false,
  money: 0,
  fundCredit: 0,
  sleep: false,
  r1: '',
  r2: '',
  r3: ''
};

export const TRACKER_PREFS_DEFAULT: TrackerPrefsDoc = {
  grab: [{ from: '2000-01-01', days: [0, 2, 3, 6] }],
  start: 0,
  targets: { sg: 0, pc: 0, moto: 0 }
};

export const TRACKER_FUNDS = [
  { id: 'sg', name: 'Quỹ xuống Sài Gòn', note: 'cọc phòng và 2 tháng tiền sống' },
  { id: 'pc', name: 'PC mới', note: 'cho IT và stream' },
  { id: 'moto', name: 'Xe côn', note: 'sau khi có PC' }
] as const;

export type FundId = (typeof TRACKER_FUNDS)[number]['id'];

export interface RoadmapPhaseDef {
  name: string;
  weeks: Array<Array<[string, string]>>;
}

// CRITICAL: Keep exact order & count so task IDs `w{n}-{i}` remain 1:1 with classic Lộ trình 90 ngày!
export const ROADMAP_PHASES: RoadmapPhaseDef[] = [
  {
    name: 'Giai đoạn 1: Nền móng',
    weeks: [
      [
        ['IT', 'Dọn repo đồ án, viết README có ảnh kết quả'],
        ['Nền', 'Dậy và ngủ đúng giờ ít nhất 5/7 ngày'],
        ['IT', 'Liệt kê 20 công ty ở Sài Gòn muốn ứng tuyển, gắn nhãn hướng'],
        ['Content', 'Chốt lịch stream T2, T5, T6 và ghi lịch lên kênh'],
        ['Content', 'Mở TikTok và trang FB, đăng chéo short đầu tiên']
      ],
      [
        ['IT', 'CV một trang, bản tiếng Việt và tiếng Anh'],
        ['IT', 'Hoàn thiện LinkedIn và GitHub profile'],
        ['Tiếng', 'Thuộc bảng Hiragana'],
        ['Tiền', 'Nhập mục tiêu cho 3 quỹ ở tab Mục tiêu']
      ],
      [
        ['IT', 'Đóng gói model thành API FastAPI /predict'],
        ['IT', 'Gửi 5 CV đầu tiên'],
        ['Content', 'Làm mẫu thumbnail dùng chung cho mọi video']
      ],
      [
        ['IT', 'Dockerfile và docker compose chạy được'],
        ['Tiếng', 'Ghi âm phần tự giới thiệu bằng tiếng Anh, 1 phút'],
        ['Review', 'Review tháng: thêm 1 thì bớt 1']
      ]
    ]
  },
  {
    name: 'Giai đoạn 2: Tăng tốc',
    weeks: [
      [
        ['IT', 'Giao diện upload ảnh, hiện kết quả chẩn đoán'],
        ['Tiếng', 'Thuộc bảng Katakana']
      ],
      [
        ['IT', 'GitHub Actions chạy test, deploy công khai'],
        ['Content', 'Thử một game mới ngoài Genshin trên stream']
      ],
      [
        ['IT', 'Dashboard so sánh Centralized và FedAvg'],
        ['Content', 'Video kể về dự án, vừa là content vừa là portfolio'],
        ['Phong cách', 'Một bộ đồ đi phỏng vấn, cắt tóc mới']
      ],
      [
        ['IT', 'Mock interview, kể dự án bằng tiếng Anh trong 2 phút'],
        ['SG', 'Chốt khu ở, ngân sách và ngày xuống Sài Gòn'],
        ['Review', 'Review tháng, chọn hướng IT chính theo tab CV']
      ]
    ]
  },
  {
    name: 'Giai đoạn 3: Tết và Sài Gòn',
    weeks: [
      [
        ['Tết', 'Chỉ cần giữ chuỗi, nghỉ với gia đình'],
        ['Content', 'Đăng một short Tết nếu thấy vui']
      ],
      [
        ['SG', 'Chuyển xuống Sài Gòn, ổn định chỗ ở'],
        ['IT', 'Gửi 10 CV, mùa tuyển dụng sau Tết'],
        ['Content', 'Vlog xuống Sài Gòn, quay bằng điện thoại']
      ],
      [
        ['IT', 'Gửi 10 CV, nhận lịch phỏng vấn'],
        ['Nền', 'Chọn lại ngày chạy Grab ở tab Khác cho lịch mới']
      ],
      [
        ['IT', 'Gửi 10 CV'],
        ['Review', 'Tổng kết 90 ngày, đặt mục tiêu 90 ngày tiếp theo']
      ]
    ]
  }
];

export const ROADMAP_WEEK_TASKS: Array<Array<[string, string]>> = ROADMAP_PHASES.flatMap(
  (p) => p.weeks
);

export const ROADMAP_STAGE_GOALS = [
  {
    id: 1,
    title: 'Trước Tết',
    range: '08/12 → 05/02',
    items: [
      ['IT', 'Dự án lá cây chạy online. CV tiếng Việt và tiếng Anh. Khoảng 30 CV gửi.'],
      ['Content', '3 buổi stream mỗi tuần đúng lịch. 2 video dài và 3 short mỗi tuần. Mở TikTok và FB, đăng chéo short.'],
      ['Ngôn ngữ', 'Giới thiệu bản thân và kể dự án bằng tiếng Anh trong 2 phút. Thuộc Hiragana và Katakana.'],
      ['Sức khỏe, phong cách', 'Gym 3 buổi mỗi tuần. Ngủ đúng giờ 5/7 ngày. Một bộ đồ đi phỏng vấn và cắt tóc mới trước tuần 8.'],
      ['Tiền', 'Đủ Quỹ xuống Sài Gòn: tiền cọc phòng và 2 tháng tiền sống.']
    ]
  },
  {
    id: 2,
    title: '3 tháng đầu ở Sài Gòn',
    range: 'Sau Tết → 06/2027',
    items: [
      ['IT', 'Có việc IT, tận dụng mùa tuyển dụng sau Tết. Mốc phụ: ít nhất 3 công ty mời phỏng vấn trước 07/03.'],
      ['Content', 'Vlog "xuống Sài Gòn" quay bằng điện thoại. Video đầu tiên kể về dự án IT. Thử một game mới ngoài Genshin.'],
      ['Ngôn ngữ', 'Phỏng vấn tiếng Anh trôi chảy. Có vốn từ tiếng Nhật N5 cơ bản.'],
      ['Sức khỏe, phong cách', 'Có lịch gym ở Sài Gòn. Mỗi tháng một nâng cấp nhỏ về đồ hoặc ngoại hình.'],
      ['Tiền', 'Bắt đầu để dành quỹ PC.']
    ]
  },
  {
    id: 3,
    title: 'Năm 2027',
    range: 'Nửa cuối năm',
    items: [
      ['IT', 'Lên chính thức, chọn hướng đi sâu.'],
      ['Content', 'Vlog quay bằng máy quay. Series IT và công nghệ.'],
      ['Ngôn ngữ', 'Chọn kỳ thi N5, sớm nhất 12/2027, khi đã tăng lên 30 phút tiếng Nhật mỗi ngày.'],
      ['Tiền', 'PC mới vào giữa năm, xe côn vào cuối năm.']
    ]
  }
] as const;

export const RHYTHM_RULES = [
  ['4 mốc cứng:', 'giờ dậy, IT 8:30–11:30 ngày tự do, stream đúng lịch, giờ lên giường. Còn lại xê dịch được.'],
  ['Ngày đủ:', 'ngày tự do có 3 giờ IT và 2 giờ content. Ngày Grab có 20 phút ngôn ngữ cộng 1 CV hoặc 1 video đã đăng (short hay video dài đều được).'],
  ['Giữ chuỗi:', 'ngày tự do cần 30 phút IT cộng 1 commit hoặc 1 CV. Ngày Grab chỉ cần 1 trong 3 việc: ngôn ngữ, CV, đăng video. Web tự tính.'],
  ['Chiều thứ sáu là ô mở:', 'làm content, thử thứ mới (chụp ảnh, phối đồ, game mới) hoặc nghỉ hẳn.'],
  ['Thêm 1 thì bớt 1:', 'muốn biến thứ mới thành việc cố định thì bớt một việc khác. Chốt ở review tháng, cuối tuần 4, 8 và 12.'],
  ['Ngày tâm trạng xuống:', 'chỉ cần giữ chuỗi, ra ngoài vận động 20 phút, nhắn cho một người bạn. Không thức khuya để bù.'],
  ['Sáng thứ hai:', '15 phút mở tab Thói quen, sửa đúng một chỉ số thấp nhất.'],
  ['Tuần Tết (tuần 9):', 'chỉ cần giữ chuỗi.'],
  ['Khi Quỹ Sài Gòn đủ:', 'cân nhắc bớt 1 ngày Grab để thành ngày IT.']
] as const;

export const WD_SHORT = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'] as const;
export const WD_FULL = [
  'Chủ nhật',
  'Thứ hai',
  'Thứ ba',
  'Thứ tư',
  'Thứ năm',
  'Thứ sáu',
  'Thứ bảy'
] as const;
export const MONDAY_FIRST_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;
