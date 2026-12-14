// apps/web/src/lib/iso6346.ts
export function validateISO6346(containerNumber: string): { isValid: boolean; message: string } {
  const clean = containerNumber.trim().toUpperCase();
  if (clean.length !== 11) {
    return { isValid: false, message: 'Số container phải có đúng 11 ký tự (4 chữ cái + 7 số)' };
  }

  const charCodeMap: Record<string, number> = {
    A: 10,
    B: 12,
    C: 13,
    D: 14,
    E: 15,
    F: 16,
    G: 17,
    H: 18,
    I: 19,
    J: 20,
    K: 21,
    L: 23,
    M: 24,
    N: 25,
    O: 26,
    P: 27,
    Q: 28,
    R: 29,
    S: 30,
    T: 31,
    U: 32,
    V: 34,
    W: 35,
    X: 36,
    Y: 37,
    Z: 38,
  };

  const letters = clean.substring(0, 4);
  const digits = clean.substring(4, 10);
  const checkDigitProvided = parseInt(clean.substring(10, 11), 10);

  if (!/^[A-Z]{4}$/.test(letters) || !/^\d{6}$/.test(digits) || isNaN(checkDigitProvided)) {
    return { isValid: false, message: 'Định dạng không đúng (4 chữ cái + 6 số + 1 số kiểm tra)' };
  }

  let sum = 0;
  for (let i = 0; i < 4; i++) {
    const val = charCodeMap[letters[i]];
    sum += val * Math.pow(2, i);
  }
  for (let i = 0; i < 6; i++) {
    const val = parseInt(digits[i], 10);
    sum += val * Math.pow(2, i + 4);
  }

  const remainder = sum % 11;
  const calculatedCheckDigit = remainder === 10 ? 0 : remainder;

  if (calculatedCheckDigit === checkDigitProvided) {
    return { isValid: true, message: 'Chuẩn ISO 6346 hợp lệ' };
  } else {
    return {
      isValid: false,
      message: `Sai số kiểm tra check-digit: mong đợi ${calculatedCheckDigit}, thực tế là ${checkDigitProvided}`,
    };
  }
}
