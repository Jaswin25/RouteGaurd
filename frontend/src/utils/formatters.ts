export function formatDuration(totalSeconds: number): string {
  const safeSeconds = Math.max(0, Math.round(totalSeconds));
  const totalMinutes = Math.round(safeSeconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) {
    return `${minutes} min`;
  }
  if (minutes === 0) {
    return `${hours} hr`;
  }
  return `${hours} hr ${minutes} min`;
}

export function formatMiles(miles: number, decimals = 0): string {
  return `${miles.toFixed(decimals)} mi`;
}

export function formatTimeOnly(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '--';
  return date.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDateTime(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '--';
  return date.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function getLocalDatetimeInputValue(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const year = date.getFullYear();
  const month = pad(date.getMonth() + 1);
  const day = pad(date.getDate());
  const hours = pad(date.getHours());
  const minutes = pad(date.getMinutes());
  return `${year}-${month}-${day}T${hours}:${minutes}`;
}

export function toTimezoneAwareIsoString(localDatetimeValue: string): string {
  // localDatetimeValue is "YYYY-MM-DDTHH:mm" in local browser time
  const parsed = new Date(localDatetimeValue);
  if (Number.isNaN(parsed.getTime())) {
    return new Date().toISOString();
  }
  const offsetMinutes = -parsed.getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const absMins = Math.abs(offsetMinutes);
  const offH = String(Math.floor(absMins / 60)).padStart(2, '0');
  const offM = String(absMins % 60).padStart(2, '0');

  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())}` +
    `T${pad(parsed.getHours())}:${pad(parsed.getMinutes())}:00${sign}${offH}:${offM}`
  );
}

export function getTimezoneDisplayLabel(localDatetimeValue?: string): string {
  const targetDate = localDatetimeValue ? new Date(localDatetimeValue) : new Date();
  const safeDate = Number.isNaN(targetDate.getTime()) ? new Date() : targetDate;
  const iana = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local';
  const offsetMinutes = -safeDate.getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const absMins = Math.abs(offsetMinutes);
  const offH = String(Math.floor(absMins / 60)).padStart(2, '0');
  const offM = String(absMins % 60).padStart(2, '0');
  const shortPart =
    new Intl.DateTimeFormat('en-US', { timeZoneName: 'short' })
      .formatToParts(safeDate)
      .find((p) => p.type === 'timeZoneName')?.value ?? '';
  return `${iana} (${shortPart ? `${shortPart}, ` : ''}UTC${sign}${offH}:${offM})`;
}
