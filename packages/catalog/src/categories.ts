export const categories = [
  { slug: "herbal", name: "ผลิตภัณฑ์สมุนไพร", blurb: "ชาสมุนไพร ยาหม่อง น้ำมันนวด และผลิตภัณฑ์จากพืชไทย" },
  { slug: "skincare", name: "ดูแลผิว", blurb: "สบู่ โลชั่น ครีมบำรุง และผลิตภัณฑ์ดูแลผิวประจำวัน" },
  { slug: "essentials", name: "ของใช้ประจำวัน", blurb: "ของใช้ในบ้านและของใช้ส่วนตัวที่หยิบใช้ได้ทุกวัน" },
] as const;

export type CategorySlug = (typeof categories)[number]["slug"];
