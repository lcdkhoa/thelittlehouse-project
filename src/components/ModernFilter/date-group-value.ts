export type DateGroupPresetToken = "today" | "yesterday" | "7days" | "30days";

export interface DateGroupDisplay {
  preset: DateGroupPresetToken | null;
  from: Date | null;
  to: Date | null;
}

const startOfDay = (d: Date): Date => {
  const result = new Date(d);
  result.setHours(0, 0, 0, 0);
  return result;
};

const addDays = (now: Date, days: number): Date => {
  const result = new Date(now);
  result.setDate(now.getDate() + days);
  return result;
};

function presetRange(token: DateGroupPresetToken, now: Date): [Date, Date] {
  switch (token) {
    case "today": {
      const day = startOfDay(now);
      return [day, day];
    }
    case "yesterday": {
      const day = startOfDay(addDays(now, -1));
      return [day, day];
    }
    case "7days":
      return [startOfDay(addDays(now, -7)), startOfDay(now)];
    case "30days":
      return [startOfDay(addDays(now, -30)), startOfDay(now)];
  }
}

function parseLocalDate(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(date.getTime()) ? null : date;
}

const formatLocalDate = (d: Date | null): string => {
  if (!d) return "";
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

export function readDateGroup(value: string[] | undefined, now: Date): DateGroupDisplay {
  if (!value || value.length === 0) return { preset: null, from: null, to: null };

  const [preset, from = "", to = ""] = value;
  if (preset === "today" || preset === "yesterday" || preset === "7days" || preset === "30days") {
    const [start, end] = presetRange(preset, now);
    return { preset, from: start, to: end };
  }

  if (preset === "custom") {
    return { preset: null, from: parseLocalDate(from), to: parseLocalDate(to) };
  }

  return { preset: null, from: null, to: null };
}

export function presetValue(token: DateGroupPresetToken): string[] {
  return [token];
}

export function customValue(from: Date | null, to: Date | null): string[] {
  if (!from && !to) return [];
  return ["custom", formatLocalDate(from), formatLocalDate(to)];
}

export const DATE_GROUP_RANGE_PRESETS: {
  token: DateGroupPresetToken;
  labelKey: string;
  getRange: () => [Date, Date];
}[] = [
  {
    token: "today",
    labelKey: "today",
    getRange: () => presetRange("today", new Date()),
  },
  {
    token: "yesterday",
    labelKey: "yesterday",
    getRange: () => presetRange("yesterday", new Date()),
  },
  {
    token: "7days",
    labelKey: "last7",
    getRange: () => presetRange("7days", new Date()),
  },
  {
    token: "30days",
    labelKey: "last30",
    getRange: () => presetRange("30days", new Date()),
  },
];
