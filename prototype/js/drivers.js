// Driver roster from AutoCount Shipping Method maintenance (Ship Via code -> driver code + phone).
// Ship Via must match the invoice text exactly. A Ship Via "D <name>" that is not listed here
// still gets a login automatically (without code/phone) so no driver is ever left out.
export const DRIVER_ROSTER = [
  { shipVia: 'D 久军', code: 'D003', phone: '9859 4760' },
  { shipVia: 'D 士跃', code: 'D010', phone: '9035 9377' },
  { shipVia: 'D David', code: 'D014', phone: '8207 6787' },
  { shipVia: 'D Hock', code: 'D016', phone: '8766 4017' },
  { shipVia: 'D 金辉', code: 'D018', phone: '9175 8047' },
  { shipVia: 'D 阿海', code: 'D028', phone: '9374 9277' },
  { shipVia: 'D 曉中', code: 'D032', phone: '8192 2177' },
  { shipVia: 'D 阿华', code: 'D037', phone: '9298 4382' },
  { shipVia: 'D Peng', code: 'D039', phone: '9834 8511' },
  { shipVia: 'D Ong', code: 'D046', phone: '9101 7665' },
  { shipVia: 'D Hoe', code: 'D048', phone: '8912 0089' },
  { shipVia: 'D Jackson', code: 'D049', phone: '8389 6170' },
  { shipVia: 'D Lam', code: 'D050', phone: '016-9515681' },
  { shipVia: 'D Tze Hua', code: 'D051', phone: '9616 1635' },
];
