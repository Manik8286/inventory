// Apple 12-character serial number decoder.
// Decodes manufacture date from serial, estimates 1-year warranty.
// Note: only works for pre-2021 Macs (12-char serials).

const YEAR_MAP = {
  C: { year: 2010, half: 1 }, D: { year: 2010, half: 2 },
  F: { year: 2011, half: 1 }, G: { year: 2011, half: 2 },
  H: { year: 2012, half: 1 }, J: { year: 2012, half: 2 },
  K: { year: 2013, half: 1 }, L: { year: 2013, half: 2 },
  M: { year: 2014, half: 1 }, N: { year: 2014, half: 2 },
  P: { year: 2015, half: 1 }, Q: { year: 2015, half: 2 },
  R: { year: 2016, half: 1 }, S: { year: 2016, half: 2 },
  T: { year: 2017, half: 1 }, V: { year: 2017, half: 2 },
  W: { year: 2018, half: 1 }, X: { year: 2018, half: 2 },
  Y: { year: 2019, half: 1 }, Z: { year: 2019, half: 2 },
  A: { year: 2020, half: 1 }, B: { year: 2020, half: 2 },
};

const WEEK_MAP = {
  '1': 1, '2': 2, '3': 3, '4': 4, '5': 5,
  '6': 6, '7': 7, '8': 8, '9': 9,
  C: 10, D: 11, F: 12, G: 13, H: 14,
  J: 15, K: 16, L: 17, M: 18, N: 19,
  P: 20, Q: 21, R: 22, S: 23, T: 24,
  V: 25, W: 26,
};

export function decodeAppleSerial(serial) {
  if (!serial || serial.length !== 12) return null;

  const yearInfo = YEAR_MAP[serial[2]?.toUpperCase()];
  const weekInHalf = WEEK_MAP[serial[3]?.toUpperCase()];
  if (!yearInfo || !weekInHalf) return null;

  const actualWeek = yearInfo.half === 1 ? weekInHalf : weekInHalf + 26;

  // First Monday of the year + (week-1) * 7 days
  const jan1 = new Date(yearInfo.year, 0, 1);
  const dayOfWeek = jan1.getDay(); // 0=Sun
  const daysToFirstMonday = dayOfWeek === 0 ? 1 : (8 - dayOfWeek) % 7 || 7;
  const manufactureDate = new Date(yearInfo.year, 0, 1 + daysToFirstMonday + (actualWeek - 1) * 7);

  const warrantyExpiry = new Date(manufactureDate);
  warrantyExpiry.setFullYear(warrantyExpiry.getFullYear() + 1);

  return {
    manufactureDate: manufactureDate.toISOString().split('T')[0],
    warrantyExpiry: warrantyExpiry.toISOString().split('T')[0],
    source: 'estimated',
    note: 'Estimated: 1 year from manufacture date (decoded from serial). AppleCare+ extends to 3 years.',
  };
}

export function isAppleDevice(asset) {
  return (
    asset.type === 'mac' ||
    (asset.manufacturer || '').toLowerCase().includes('apple')
  );
}

export function isDellDevice(asset) {
  return (asset.manufacturer || '').toLowerCase().includes('dell');
}
