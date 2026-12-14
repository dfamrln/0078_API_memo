const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const HEX_RE = /^#[0-9A-Fa-f]{6}$/;

const isBlank = (v) => typeof v !== 'string' || v.trim() === '';
const isEmail = (v) => typeof v === 'string' && EMAIL_RE.test(v.trim());
const isHexColor = (v) => typeof v === 'string' && HEX_RE.test(v);
const toId = (v) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};

module.exports = { isBlank, isEmail, isHexColor, toId };
