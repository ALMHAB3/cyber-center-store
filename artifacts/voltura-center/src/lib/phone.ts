function toWesternDigits(value: string) {
  return value
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0));
}

export function normalizeLibyanPhone(value: string) {
  let compact = toWesternDigits(value.trim()).replace(/[\s\-()]/g, "");

  if (compact.startsWith("+218")) compact = compact.slice(4);
  else if (compact.startsWith("00218")) compact = compact.slice(5);
  else if (compact.startsWith("218")) compact = compact.slice(3);

  if (compact.startsWith("0")) return compact;
  if (compact.startsWith("9")) return `0${compact}`;
  return compact;
}

export function libyanNationalDigits(value: string) {
  let digits = toWesternDigits(value).replace(/\D/g, "");

  if (digits.startsWith("00218")) digits = digits.slice(5);
  else if (digits.startsWith("218")) digits = digits.slice(3);
  if (digits.startsWith("0")) digits = digits.slice(1);

  return digits.slice(0, 9);
}

export function formatLibyanNationalDigits(digits: string) {
  if (digits.length <= 2) return digits;
  if (digits.length <= 5) return `${digits.slice(0, 2)} ${digits.slice(2)}`;
  return `${digits.slice(0, 2)} ${digits.slice(2, 5)} ${digits.slice(5)}`;
}
