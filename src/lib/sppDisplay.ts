export interface JumlahNunggakDisplay {
  label: string;
  value: string;
  isAdvanceCredit: boolean;
}

export function formatJumlahNunggakDisplay(rawValue: string | undefined): JumlahNunggakDisplay {
  const trimmed = (rawValue ?? '').trim();
  if (!trimmed || trimmed === '-') {
    return {
      label: 'Jumlah Nunggak',
      value: '0',
      isAdvanceCredit: false,
    };
  }

  // Detect negative values like "-1,000,000", "- 500.000", or "Rp -1,000,000"
  const isNegative = /^-/.test(trimmed) || /^rp\s*-/i.test(trimmed);
  if (isNegative) {
    const positiveValue = trimmed.replace(/-\s*/, '').trim();
    const numericDigits = positiveValue.replace(/[^0-9]/g, '');
    if (numericDigits && Number(numericDigits) > 0) {
      return {
        label: 'SPP bulan berikutnya sudah',
        value: positiveValue,
        isAdvanceCredit: true,
      };
    }
    return {
      label: 'Jumlah Nunggak',
      value: '0',
      isAdvanceCredit: false,
    };
  }

  return {
    label: 'Jumlah Nunggak',
    value: trimmed,
    isAdvanceCredit: false,
  };
}
