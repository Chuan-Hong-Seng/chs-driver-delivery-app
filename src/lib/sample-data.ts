import "server-only";
import { sgDay } from "@/lib/dates";
import type { CreditNote, Invoice } from "@/lib/types";

// SAMPLE DATA until the Inistate connection is added.
// Invoices are copied from real Inistate invoices dated 2026-12-05 (Ship Via D 曉中 / D 士跃),
// with their dates moved to "today" (off 0) / "tomorrow" (off 1) in Singapore time.
// Credit notes marked CN-DEMO-* are invented (none of these customers had an unused one).

type RawLine = [id: string, code: string, d1: string, d2: string, qty: number, uom: string, price: number, sub: number];
type Raw = {
  no: string; off: number; via: string; code: string; name: string; phone: string; att: string; email: string;
  addr: string[]; terms: string; total: number; ex: number; tax: number; lines: RawLine[];
};

// line: [id, itemCode, description1, description2, qty, uom, unitPrice, subtotal]
const RAW: Raw[] = [
  { no: 'I-26121021', off: 0, via: 'D 曉中', code: '3000/J221', name: 'Jalan Seh Chuan 01-018', phone: '9008 4977', att: '', email: '',
    addr: ['2A Jalan Seh Chuan, #01-018', 'Bukit Timah Wet Market & Food Centre', 'Singapore', ''], terms: 'C.O.D.', total: 98, ex: 89.91, tax: 8.09,
    lines: [['31787575', 'GRAIN-RICE-G001-007', '金凤 - 香米 25KG / SACK', '', 1, '袋 SACK', 59, 59],
            ['31800813', 'SUGAR-WHITE FINE-M001-005', '蜜朋 - 幼糖 @KG', '', 1, '袋 SACK', 30.5, 30.5],
            ['31800814', 'BEAN CURD-FERMENTED-F001-001', '翡翠牌 - 伏中红腐乳 2.5KG / BTL', '', 1, '罐 BTL', 8.5, 8.5]] },
  { no: 'I-26121023', off: 0, via: 'D 曉中', code: '3000/P028', name: 'Pending 117 01-222', phone: '6762 8551', att: '', email: '',
    addr: ['117 Pending Road, #01-222', '', 'Singapore', ''], terms: 'C.O.D.', total: 24, ex: 22.02, tax: 1.98,
    lines: [['31787903', 'PEANUT-KERNEL-C001-002', '全兴美 - 旭日山东大花生 ⋞ 35 / 40 ⋟ 300G / PKT', '', 3, '包 PKT', 2, 6],
            ['31787905', 'SAUCES-SWEET-A001-001', 'ABC - 甜酱油 620ML / BTL', '', 3, '瓶 BTL', 4, 12],
            ['31787907', 'SAUCES-ASAM-H001-001', '亿家香 - 亚参鱼即煮酱料 180G / PKT', '', 3, '包 PKT', 2, 6]] },
  { no: 'I-26121024', off: 0, via: 'D 曉中', code: '3000/P014', name: 'Guan Keat Provision Shop', phone: ' 9387 3715', att: 'Alex/Yani', email: '',
    addr: ['Guan Keat Provision Shop', '源吉杂货店', 'Blk 117 Pending Road', '#01-224'], terms: 'C.O.D.', total: 185.3, ex: 170, tax: 15.3,
    lines: [['31787942', 'NOODLES-VERMICELLI-C001-004', '辣椒 - 米粉〘 人民 〙400G / PKT', '', 2, '包装 PK', 14, 28],
            ['31787944', 'FLOUR-CASSAVA-F001-002', '金飞人 - 大茨粉 500G / PKT', '', 1, '包装 PK', 10, 10],
            ['31787946', 'FLOUR-COATING-E001-001', '三象 - 粘米粉 600G / PKT', '', 10, '包 PKT', 1.2, 12],
            ['31787948', 'FLOUR-COATING-E001-002', '三象 - 糯米粉 600G / PKT', '', 10, '包 PKT', 1.5, 15],
            ['31787950', 'FLOUR-COATING-B001-001', '碗 - 纯正粟米粉 400G / PKT', '10Pkt/PACK\n5PACK/SACK\n1Pallet=1500PKT (30SACK)', 1, '包装 PK', 8.5, 8.5],
            ['31787952', 'SAUCES-ASAM-O001-004', '亚洲 - 亚叁膏 300G / PKT', '', 1, '包装 PK', 6.8, 6.8],
            ['31787954', 'PEANUT-KERNEL-C001-001', '全兴美 - 安南白花生〖 白 〗300G / PKT', '', 10, '包 PKT', 1.8, 18],
            ['31787956', 'BEAN-GREEN-C001-002', '全兴美 - 绿豆 300G / PKT', '', 10, '包 PKT', 1.4, 14],
            ['31787958', 'SEASONINGS-MSG-A001-007', '味之素 - 味精 300G / PKT', '', 2, '包装 PK', 12, 24],
            ['31787960', 'SEASONINGS-MSG-A001-005', '味之素 - 味精 72G / PKT', '', 1, '盒 BOX', 16, 16],
            ['31787964', 'SEASONINGS-SALT-B001-001', '碗 - 小盐 250G / PKT', '', 2, '包装 PK', 1.5, 3],
            ['31787966', 'PLANT MILK-COCONUT-K001-001', 'KARA - 椰浆 200ML / PKT', '', 1, '箱 CTN', 30, 30]] },
  { no: 'I-26121025', off: 1, via: 'D 曉中', code: '300-J001', name: 'Jalan Seh Chuan 01-030', phone: '', att: '', email: '',
    addr: ['2A Jalan Seh Chuan, #01-030', 'Bukit Timah Wet Market & Food Centre', 'Singapore', ''], terms: 'C.O.D.', total: 38, ex: 34.86, tax: 3.14,
    lines: [['31788007', 'GRAIN-RICE-P001-001', '祥龙 - 茉莉香米〘 老花 〙25KG / SACK', '', 1, '袋 SACK', 38, 38]] },
  { no: 'I-26121027', off: 0, via: 'D 士跃', code: '3000/S012', name: 'Serangoon 152A 01-378', phone: '9792 2403', att: '', email: '',
    addr: ['152A Serangoon North Ave 1, #01-378', '', 'Singapore', ''], terms: 'C.O.D.', total: 141.4, ex: 129.72, tax: 11.68,
    lines: [['31788039', 'SAUCES-BAKKUTTEH-I001-001', '爱丽施 - 肉骨茶 $2.20 20G / PKT', '', 1, '排 ROW', 43, 42],
            ['31788041', 'SAUCES-BAKKUTTEH-T001-004', '大声公 - 肉骨茶 30G / PKT', '', 1, '排 ROW', 21, 21],
            ['31788043', 'FRIED-SLIVERFISH-N001-002', '娘惹 - 炸银鱼 110G / BOWL', 'Repack from Fried Silver Anchovy', 3, '碗 BOWL', 6, 18],
            ['31788045', 'PEANUT-ANCHOVIES-N001-001', '娘惹 - 花生江鱼仔 210G / BOWL', '', 3, '碗 BOWL', 3, 9],
            ['31788047', 'DESSERTS-ATTAP SEED-A001-001', '亞答子 200G / BOWL', '', 3, '碗 BOWL', 1.5, 4.5],
            ['31788049', 'WRAP-SPRING ROLL-S001-002', 'SAFOCO - 越南 22CM 米纸 300G / PKT', '', 2, '包 PKT', 1.7, 3.4],
            ['31788051', 'SEASONINGS-SEAFOOD-C001-001', 'CAP MENARA - 圆岜拉煎 80G / PKT', '', 1, '包装 PK', 8.5, 8.5],
            ['31788053', 'NOODLES-VERMICELLI-C001-004', '辣椒 - 米粉〘 人民 〙400G / PKT', '', 1, '包装 PK', 14, 14],
            ['31788055', 'NOODLE-YI MIAN-T001-001', '潮美 - 砂煲面 380G / PKT * 不能退 *', '', 1, '箱 CTN', 21, 21]] },
  { no: 'I-26121030', off: 0, via: 'D 士跃', code: '3000/G036', name: 'Guan Yew Seng Trading', phone: '9277 6687', att: '', email: '',
    addr: ['Guan Yew Seng Trading', '', 'Blk 154 Serangoon North Ave 1', '#01-394'], terms: 'C.O.D.', total: 154.85, ex: 142.06, tax: 12.79,
    lines: [['31788087', 'SAUCES-BAKKUTTEH-I001-001', '爱丽施 - 肉骨茶 $2.20 20G / PKT', '', 1, '排 ROW', 43, 43],
            ['31788089', 'SAUCES-BAKKUTTEH-S001-001', '松发 - 肉骨茶〘 排 〙30G / PKT * 不能退 *', '', 1, '排 ROW', 25.5, 25.5],
            ['31788093', 'SEASONINGS-COMPOSITE-K001-002', '家乐 - 好吃 ⋞ 大 ⋟ 300G / PKT', '', 1, '箱 CTN', 28, 28],
            ['31788095', 'SOUP-BASE PACK-A001-001', 'ADABI - 骨头汤 13G / PKT * 不能退 *', '', 1, '排 ROW', 13.5, 13.5],
            ['31788097', 'SEASONINGS-MSG-T001-001', '天厨 - 小佛手味精 100G / CAN', '', 1, '包装 PK', 21.6, 21.6],
            ['31788099', 'SEASONINGS-SEAFOOD-C001-002', '锺金泉 - 岜拉煎 225g / PKT', '', 5, '包 PKT', 2.8, 14],
            ['31788101', 'SEASONINGS-SEAFOOD-S001-002', '沈成利 - 岜拉煎 小 240G / PKT', '', 5, '包 PKT', 1.85, 9.25]] },
  { no: 'I-26121028', off: 0, via: 'D 士跃', code: '3000/L114', name: 'Lam Grocer', phone: '9821 8295', att: '', email: '',
    addr: ['Lam Grocer', '送货时间 2pm-8pm', 'Blk 210 Hougang Street 21', '#01-225'], terms: 'C.O.D.', total: 353.8, ex: 324.59, tax: 29.21,
    lines: [['31788108', 'SAUCES-CHILLI-M001-002', '美极 - 辣椒酱 ⋞ 小 ⋟ 340G / BTL * 不能退 *', '', 2, '箱 CTN', 36.4, 72.8],
            ['31788112', 'SAUCES-OYSTER-M001-001', '美极 - 鲜味蚝油 500G / BTL * 不能退 *', '', 1, '箱 CTN', 37, 37],
            ['31788116', 'SAUCES-TOMATO-M001-001', '美极 - 茄汁酱 ⋞ 小 ⋟ 325G / BTL * 不能退 *', '', 2, '箱 CTN', 36.4, 72.8],
            ['31788118', 'SAUCES-TOMATO-M001-002', '美极 - 茄汁酱 ⋞ 大 ⋟ 475G / BTL * 不能退 *', '', 4, '打 DOZ', 23, 92],
            ['31789064', 'SAUCES-MIXED-M001-001', '美极 - 鲜味汁 ⋞ 小 ⋟ 200ML / BTL * 不能退 *', '', 2, '小箱 CTN', 39.6, 79.2]] },
  { no: 'I-26121029', off: 0, via: 'D 士跃', code: '3000/S185', name: 'Serangoon 154 01-392', phone: '8338 3031', att: '', email: '',
    addr: ['', '', 'Blk 154 Serangoon North Ave 1', '#01-392'], terms: 'C.O.D.', total: 16.5, ex: 15.14, tax: 1.36,
    lines: [['31788154', 'PERSERVED-VEGETABLES-S001-001', '宋兴 - 泰国酸菜 350G / PKT', '', 5, '包 PKT', 1.2, 6],
            ['31788156', 'BEAN CURD-DRY-C001-011', '全丰盛 - 炸条 100G / PKT', '', 10, '包 PKT', 1.05, 10.5]] },
  { no: 'I-26121034', off: 1, via: 'D 士跃', code: '3000/C010', name: 'Chop Ah Tat', phone: '8158 6376', att: '', email: '',
    addr: ['309 Hougang Ave 5, #01-293', '', 'Singapore', ''], terms: 'C.O.D.', total: 89.2, ex: 81.83, tax: 7.37,
    lines: [['31788205', 'SAUCES-ASAM-O001-004', '亚洲 - 亚叁膏 300G / PKT', '', 1, '包装 PK', 6.8, 6.8],
            ['31788207', 'PEANUT-KERNEL-W001-001', '安南白花生〘 煮汤 〙@KG', '盛德旭日花生仁 60/70 also call it 白沫花生', 1, '包 3 KG', 10.8, 10.8],
            ['31788209', 'BEAN-YELLOW-S001-001', '黄豆 @ KG', '', 3, '公斤 KG', 2.2, 6.6],
            ['31788211', 'SPICES-WHITE PEPPER-R001-004', '鸡标 - 白胡椒粉 ⋞ 小 ⋟ 35G / BTL', '', 1, '包装 PK', 11.5, 11.5],
            ['31788213', 'GRAIN-BARLEY-C001-001', '宝庆薏米 @KG', '', 1, '包 3KG', 13.5, 13.5],
            ['31788215', 'FRIED-SHALLOTS-N001-002', '娘惹 - 炸油葱〖 青贴 〗100G / PKT', '', 1, '串 BDL', 15, 15],
            ['31788217', 'BEAN CURD-DRY-M001-001', '马来豆枝 + 金针 + 木耳 + 冬粉 40G / PKT * 不能退 *', '', 1, '串 BDL', 11, 11],
            ['31788219', 'NOODLES-VERMICELLI-A001-001', 'A1 - 米粉 455G / PKT', '', 5, '包 PKT', 2.8, 14]] },
  { no: 'I-26121031', off: 1, via: 'D 士跃', code: '3000/0250', name: '引江', phone: '9869 8266', att: '', email: '',
    addr: ['154 Serangoon North Ave 1, #01-398', '', 'Singapore', ''], terms: 'C.O.D.', total: 209.5, ex: 192.2, tax: 17.3,
    lines: [['31788224', 'SAUCES-CURRY-C001-001', '夫妻 - 咖哩鸡即煮料 200G / PKT', '', 1, '包装 PK', 19, 19],
            ['31788226', 'SAUCES-SAMBAL-H001-002', '好啦 - 即煮参峇虾酱 200G / PKT', '', 1, '包装 PK', 28, 28],
            ['31788228', 'SAUCES-BAKKUTTEH-S001-004', '松发 - 卤肉香料 25G / PKT * 不能退 *', '', 1, '排 ROW', 25.5, 25.5],
            ['31788230', 'SEASONINGS-MSG-T001-001', '天厨 - 小佛手味精 100G / CAN', '', 1, '包装 PK', 21.6, 21.6],
            ['31788232', 'SEASONINGS-MSG-K001-007', '家乐 - 江鱼精块 60G / PKT', '', 1, '打 DOZ', 18, 18],
            ['31788234', 'SEASONINGS-COMPOSITE-K001-003', '家乐 - 好吃 ⋞ 小 ⋟ 100G / PKT', '', 1, '箱 CTN', 18, 18],
            ['31788236', 'SEASONINGS-MSG-A001-005', '味之素 - 味精 72G / PKT', '', 1, '盒 BOX', 16, 16],
            ['31788238', 'BEAN CURD-DRY-M001-001', '马来豆枝 + 金针 + 木耳 + 冬粉 40G / PKT * 不能退 *', '', 1, '串 BDL', 11, 11],
            ['31788240', 'SAUCES-ASAM-O001-004', '亚洲 - 亚叁膏 300G / PKT', '', 1, '包装 PK', 6.8, 6.8],
            ['31788242', 'SAUCES-ASAM-H001-001', '亿家香 - 亚参鱼即煮酱料 180G / PKT', '', 1, '打 DOZ', 24, 24],
            ['31788244', 'SAUCES-CHINESE-H001-003', '亿家香 - 酸甜酱 100G / PKT', '', 1, '打 DOZ', 21.6, 21.6]] },
];

export function sampleInvoices(): Invoice[] {
  return RAW.map((r) => ({
    no: r.no, date: sgDay(r.off), shipVia: r.via, customerCode: r.code, customerName: r.name,
    phone: r.phone, attention: r.att, email: r.email, address: r.addr, terms: r.terms,
    total: r.total, totalEx: r.ex, tax: r.tax,
    lines: r.lines.map(([id, code, d1, d2, qty, uom, price, sub]) => ({ id, code, d1: d1.trim(), d2, qty, uom, price, sub })),
  }));
}

export function sampleCreditNotes(): CreditNote[] {
  const list: Omit<CreditNote, "kind">[] = [
    { no: "CN-DEMO-01", customerCode: "3000/P014", date: sgDay(-3), reason: "退货已拿回", unapplied: 3,
      lines: [{ code: "SEASONINGS-SALT-B001-001", d1: "碗 - 小盐 250G / PKT", qty: 2, uom: "包装 PK", sub: 3 }] },
    { no: "CN-DEMO-02", customerCode: "3000/L114", date: sgDay(-5), reason: "Promotion discount 折扣", unapplied: 20,
      lines: [{ code: "", d1: "Discount 折扣", qty: 1, uom: "", sub: 20 }] },
    { no: "CN-DEMO-03", customerCode: "3000/G036", date: sgDay(-2), reason: "退货已拿回", unapplied: 5.6,
      lines: [{ code: "SEASONINGS-SEAFOOD-C001-002", d1: "锺金泉 - 岜拉煎 225g / PKT", qty: 2, uom: "包 PKT", sub: 5.6 }] },
    { no: "CN-DEMO-04", customerCode: "3000/G036", date: sgDay(-9), reason: "价格调整 Price adjustment", unapplied: 2,
      lines: [{ code: "", d1: "Price adjustment 价格调整", qty: 1, uom: "", sub: 2 }] },
  ];
  return list.map((c) => ({ ...c, kind: c.lines.some((l) => l.code) ? "return" : "discount" }));
}
