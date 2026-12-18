export const PIN_DEVICE_COOKIE = "nlight_pos_pin_device";
export const POS_COOKIE_PATH = process.env.NEXT_PUBLIC_BASE_PATH || "/";
export function staffPinKey() {
  const key = process.env.NLIGHT_STAFF_PIN_KEY;
  return process.env.NLIGHT_ENABLE_STAFF_PIN === "1" && key && /^[0-9a-f]{64}$/i.test(key) ? key : null;
}