export type ParsedValueStatus = "explicit" | "inferred" | "missing" | "proposed" | "invalid";

export type ParsedStay = {
  id: string;
  raw: string;
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  guestCount: string;
  guestCountStatus: ParsedValueStatus;
  adults: string;
  adultsStatus: ParsedValueStatus;
  children: string;
  childrenStatus: ParsedValueStatus;
  infants: string;
  infantsStatus: ParsedValueStatus;
  hasBaby: string;
  hasBabyStatus: ParsedValueStatus;
  guestCountsIssue: "invalid" | "contradictory" | null;
  arrivalDate: string;
  arrivalDateStatus: ParsedValueStatus;
  departureDate: string;
  departureDateStatus: ParsedValueStatus;
  issueFlag: string;
  note: string;
};

const monthNumbers: Record<string, number> = {
  janvier: 1,
  fevrier: 2,
  février: 2,
  mars: 3,
  avril: 4,
  mai: 5,
  juin: 6,
  juillet: 7,
  aout: 8,
  août: 8,
  septembre: 9,
  octobre: 10,
  novembre: 11,
  decembre: 12,
  décembre: 12,
};

export type StayDateRangeValidation =
  | { valid: true }
  | { valid: false; reason: "missing" | "invalid" | "chronology" };

function getMonthNumber(month: string) {
  const normalizedMonth = month.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");
  return monthNumbers[normalizedMonth] ?? monthNumbers[month.toLowerCase()];
}

function getDaysInMonth(year: number, month: number) {
  if (month === 2) {
    const isLeapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    return isLeapYear ? 29 : 28;
  }
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

function isValidCalendarDate(year: number, month: number, day: number) {
  return year >= 1 && year <= 9999 && month >= 1 && month <= 12 && day >= 1 && day <= getDaysInMonth(year, month);
}

function toIsoDate(day: string, month: string | undefined, year: number) {
  if (!month) return null;
  const monthNumber = getMonthNumber(month);
  const numericDay = Number(day);
  if (!monthNumber || !isValidCalendarDate(year, monthNumber, numericDay)) return null;
  return `${year}-${String(monthNumber).padStart(2, "0")}-${String(numericDay).padStart(2, "0")}`;
}

function isValidIsoDate(value: string) {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return false;
  return isValidCalendarDate(Number(match[1]), Number(match[2]), Number(match[3]));
}

export function validateStayDateRange(arrivalDate: string, departureDate: string): StayDateRangeValidation {
  if (!arrivalDate || !departureDate) return { valid: false, reason: "missing" };
  if (!isValidIsoDate(arrivalDate) || !isValidIsoDate(departureDate)) {
    return { valid: false, reason: "invalid" };
  }
  if (departureDate <= arrivalDate) return { valid: false, reason: "chronology" };
  return { valid: true };
}

function splitGuestName(value: string) {
  const cleaned = value
    .replace(/\s+[–-]\s+.*$/, "")
    .replace(/\s+/g, " ")
    .trim();
  const parts = cleaned.split(" ").filter(Boolean);
  return {
    firstName: parts[0] ?? "",
    lastName: parts.slice(1).join(" "),
    note: value.includes("–") || value.includes("-") ? value.replace(cleaned, "").replace(/^[\s–-]+/, "").trim() : "",
  };
}

function parseDateRange(
  block: string,
  suggestedYear: number,
): Pick<ParsedStay, "arrivalDate" | "arrivalDateStatus" | "departureDate" | "departureDateStatus"> {
  const monthPattern =
    "janvier|fevrier|février|mars|avril|mai|juin|juillet|aout|août|septembre|octobre|novembre|decembre|décembre";
  const rangeRegex = new RegExp(
    `(\\d{1,2})\\s*(${monthPattern})?\\s*(\\d{4})?\\s*(?:→|->|jusqu.?au|au|-)\\s*(\\d{1,2})\\s*(${monthPattern})(?:\\s*(\\d{4}))?`,
    "i",
  );
  const rangeMatch = block.match(rangeRegex);
  if (rangeMatch) {
    const [, startDay, startMonthRaw, startYearRaw, endDay, endMonthRaw, endYearRaw] = rangeMatch;
    const startMonth = startMonthRaw || endMonthRaw;
    const startMonthNumber = getMonthNumber(startMonth);
    const endMonthNumber = getMonthNumber(endMonthRaw);
    const crossesYear = Boolean(startMonthNumber && endMonthNumber && startMonthNumber > endMonthNumber);
    const explicitStartYear = startYearRaw ? Number(startYearRaw) : undefined;
    const explicitEndYear = endYearRaw ? Number(endYearRaw) : undefined;
    const arrivalYear =
      explicitStartYear ??
      (explicitEndYear !== undefined ? explicitEndYear - (crossesYear ? 1 : 0) : suggestedYear);
    const departureYear =
      explicitEndYear ??
      (explicitStartYear !== undefined
        ? explicitStartYear + (crossesYear ? 1 : 0)
        : suggestedYear + (crossesYear ? 1 : 0));
    const arrivalYearStatus: ParsedValueStatus =
      explicitStartYear !== undefined
        ? "explicit"
        : explicitEndYear !== undefined && !crossesYear
          ? "inferred"
          : "proposed";
    const departureYearStatus: ParsedValueStatus =
      explicitEndYear !== undefined
        ? "explicit"
        : explicitStartYear !== undefined && !crossesYear
          ? "inferred"
          : "proposed";
    const arrivalDate = toIsoDate(startDay, startMonth, arrivalYear);
    const departureDate = toIsoDate(endDay, endMonthRaw, departureYear);

    return {
      arrivalDate: arrivalDate ?? "",
      arrivalDateStatus: arrivalDate
        ? arrivalYearStatus === "proposed"
          ? "proposed"
          : startMonthRaw
            ? arrivalYearStatus
            : "inferred"
        : "invalid",
      departureDate: departureDate ?? "",
      departureDateStatus: departureDate ? departureYearStatus : "invalid",
    };
  }

  const untilRegex = new RegExp(`jusqu.?au\\s*(\\d{1,2})\\s*(${monthPattern})(?:\\s*(\\d{4}))?`, "i");
  const untilMatch = block.match(untilRegex);
  if (untilMatch) {
    const [, day, month, yearRaw] = untilMatch;
    const departureDate = toIsoDate(day, month, yearRaw ? Number(yearRaw) : suggestedYear);
    return {
      arrivalDate: "",
      arrivalDateStatus: "missing",
      departureDate: departureDate ?? "",
      departureDateStatus: departureDate ? (yearRaw ? "explicit" : "proposed") : "invalid",
    };
  }

  const singleDateRegex = new RegExp(`(\\d{1,2})\\s*(${monthPattern})(?:\\s*(\\d{4}))?`, "i");
  const singleDateMatch = block.match(singleDateRegex);
  if (singleDateMatch) {
    const [, day, month, yearRaw] = singleDateMatch;
    const arrivalDate = toIsoDate(day, month, yearRaw ? Number(yearRaw) : suggestedYear);
    return {
      arrivalDate: arrivalDate ?? "",
      arrivalDateStatus: arrivalDate ? (yearRaw ? "explicit" : "proposed") : "invalid",
      departureDate: "",
      departureDateStatus: "missing",
    };
  }

  return {
    arrivalDate: "",
    arrivalDateStatus: "missing" as const,
    departureDate: "",
    departureDateStatus: "missing" as const,
  };
}

type ParsedCount = {
  value: string;
  status: ParsedValueStatus;
  contradictory: boolean;
};

function findCountMentions(block: string, unitPattern: string) {
  const pattern = new RegExp(
    `(?:^|[^\\d.,+-])([+-]?\\d+(?:[.,]\\d+)?)[ \\t]*(?:${unitPattern})(?=$|[ \\t]|[+,;:.!?)]|\\n)`,
    "gi",
  );
  return Array.from(block.matchAll(pattern), (match) => match[1].replace(/^\+/, ""));
}

function parseCountCategory(
  block: string,
  unitPattern: string,
  mentionPattern: RegExp,
  zeroPattern?: RegExp,
): ParsedCount {
  const rawCounts = findCountMentions(block, unitPattern);
  const values = rawCounts
    .filter(isValidOptionalGuestCount)
    .map(Number);
  if (zeroPattern?.test(block)) values.push(0);

  const contradictory = new Set(values).size > 1;
  if (rawCounts.some((value) => !isValidOptionalGuestCount(value))) {
    return { value: "", status: "invalid", contradictory };
  }
  if (contradictory) return { value: "", status: "invalid", contradictory: true };
  if (values.length > 0) return { value: String(values[0]), status: "explicit", contradictory: false };
  if (!mentionPattern.test(block)) return { value: "", status: "missing", contradictory: false };
  if (/inconnu|inconnue|inconnus|inconnues/i.test(block)) {
    return { value: "", status: "invalid", contradictory: false };
  }
  return { value: "", status: "proposed", contradictory: false };
}

function parseGuestCounts(
  block: string,
): Pick<
  ParsedStay,
  | "guestCount"
  | "guestCountStatus"
  | "adults"
  | "adultsStatus"
  | "children"
  | "childrenStatus"
  | "infants"
  | "infantsStatus"
  | "hasBaby"
  | "hasBabyStatus"
  | "guestCountsIssue"
> {
  const guestCount = parseCountCategory(block, "(?:personnes?|voyageurs?)", /(?:personnes?|voyageurs?)/i);
  const adults = parseCountCategory(
    block,
    "adult(?:e|es)?",
    /adult/i,
    /(?:\bsans\s+adult(?:e|es)?|\baucun(?:e)?\s+adult(?:e|es)?|\bpas\s+d['’]?\s*adult(?:e|es)?)/i,
  );
  const children = parseCountCategory(
    block,
    "enfants?",
    /enfant/i,
    /(?:\bsans\s+enfants?|\baucun(?:e)?\s+enfants?|\bpas\s+d['’]?\s*enfants?)/i,
  );
  const infants = parseCountCategory(
    block,
    "b[ée]b[ée]s?",
    /b[ée]b[ée]/i,
    /(?:\bsans\s+b[ée]b[ée]s?|\baucun(?:e)?\s+b[ée]b[ée]s?|\bpas\s+de\s+b[ée]b[ée]s?)/i,
  );

  let hasBaby = "";
  let hasBabyStatus: ParsedValueStatus = "missing";
  if (infants.status === "invalid") {
    hasBabyStatus = "invalid";
  } else if (infants.status === "explicit") {
    hasBaby = Number(infants.value) > 0 ? "yes" : "no";
    hasBabyStatus = "explicit";
  } else if (infants.status === "proposed") {
    hasBaby = "yes";
    hasBabyStatus = "explicit";
  }

  const statusIssue = [guestCount, adults, children, infants].some((count) => count.contradictory);
  const validation = validateGuestCounts({
    guestCount: guestCount.value,
    adults: adults.value,
    children: children.value,
    infants: infants.value,
    hasBaby,
  });
  const hasInvalidStatus = [guestCount, adults, children, infants].some((count) => count.status === "invalid");
  const guestCountsIssue = statusIssue || validation.reason === "contradictory"
    ? "contradictory"
    : hasInvalidStatus || validation.reason === "invalid"
      ? "invalid"
      : null;

  let guestCountValue = guestCount.value;
  let guestCountStatus = guestCount.status;
  if (!guestCountsIssue && guestCountStatus === "missing" && validation.valid && validation.guestCount !== null) {
    guestCountValue = String(validation.guestCount);
    guestCountStatus = "inferred";
  }

  let adultsValue = adults.value;
  let adultsStatus = adults.status;
  if (
    !guestCountsIssue && adultsStatus === "missing" &&
    guestCount.value &&
    children.status === "explicit" &&
    infants.status === "explicit" &&
    validation.valid
  ) {
    const inferredAdults = validation.guestCount === null ? null : Number(guestCount.value) - Number(children.value) - Number(infants.value);
    if (inferredAdults !== null && Number.isSafeInteger(inferredAdults) && inferredAdults >= 0) {
      adultsValue = String(inferredAdults);
      adultsStatus = "inferred";
    }
  }

  return {
    guestCount: guestCountValue,
    guestCountStatus,
    adults: adultsValue,
    adultsStatus,
    children: children.value,
    childrenStatus: children.status,
    infants: infants.value,
    infantsStatus: infants.status,
    hasBaby,
    hasBabyStatus,
    guestCountsIssue,
  };
}

function isPlanningIntro(line: string) {
  return /^(saison|planning|airbnb|booking|séjours?)/i.test(line);
}

function hasStayDetails(line: string) {
  return (
    /^\d/.test(line) ||
    /(?:personnes?|voyageurs?|adultes?|enfants?|bébés?|jusqu.?au|arriv|départ)/i.test(line) ||
    /(?:\+?\d[\d\s().-]{7,}\d)/.test(line) ||
    /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(line)
  );
}

function isLikelyGuestHeading(line: string) {
  return line.length <= 80 && /[A-Za-zÀ-ÿ]/.test(line) && !hasStayDetails(line);
}

function splitPlanningIntoStayBlocks(value: string) {
  const lines = value
    .split(/\r?\n/g)
    .map((line) => line.trim())
    .filter(Boolean)
    .filter((line) => !isPlanningIntro(line));

  const blocks: string[] = [];
  let current: string[] = [];

  for (const line of lines) {
    if (isLikelyGuestHeading(line)) {
      if (current.length) blocks.push(current.join("\n"));
      current = [line];
      continue;
    }

    if (!current.length) current = [`Voyageur ${blocks.length + 1}`];
    current.push(line);
  }

  if (current.length) blocks.push(current.join("\n"));
  return blocks;
}

function isConfirmed(status: ParsedValueStatus) {
  return status === "explicit" || status === "inferred";
}

export function isValidOptionalGuestCount(value: string) {
  return /^\d+$/.test(value.trim()) && Number(value) <= 2_147_483_647;
}

export type GuestCountInput = {
  guestCount: string;
  adults: string;
  children: string;
  infants: string;
  hasBaby: string;
};

export type GuestCountValidation = {
  valid: boolean;
  reason: "invalid" | "contradictory" | null;
  guestCount: number | null;
  adultsCount: number | null;
  childrenCount: number | null;
  infantsCount: number | null;
  babyPresence: boolean | null;
};

function readGuestCount(value: string) {
  if (!value.trim()) return { valid: true, count: null };
  if (!isValidOptionalGuestCount(value)) return { valid: false, count: null };
  return { valid: true, count: Number(value) };
}

export function validateGuestCounts(input: GuestCountInput): GuestCountValidation {
  const total = readGuestCount(input.guestCount);
  const adults = readGuestCount(input.adults);
  const children = readGuestCount(input.children);
  const infants = readGuestCount(input.infants);
  const babyPresence =
    input.hasBaby === "" ? null : input.hasBaby === "yes" ? true : input.hasBaby === "no" ? false : undefined;
  const values = [total, adults, children, infants];
  if (values.some((value) => !value.valid) || babyPresence === undefined) {
    return {
      valid: false,
      reason: "invalid",
      guestCount: null,
      adultsCount: adults.count,
      childrenCount: children.count,
      infantsCount: infants.count,
      babyPresence: null,
    };
  }

  let resolvedBabyPresence = babyPresence;
  let reason: GuestCountValidation["reason"] = null;
  if (infants.count !== null) {
    const countPresence = infants.count > 0;
    if (resolvedBabyPresence !== null && resolvedBabyPresence !== countPresence) reason = "contradictory";
    resolvedBabyPresence = countPresence;
  }

  const categoryCounts = [adults.count, children.count, infants.count];
  const knownCategoryTotal = categoryCounts.reduce<number>((sum, count) => sum + (count ?? 0), 0);
  const allCategoriesKnown = categoryCounts.every((count) => count !== null);
  const minimum = knownCategoryTotal + (infants.count === null && resolvedBabyPresence === true ? 1 : 0);
  if (minimum > 2_147_483_647) reason = "invalid";
  if (
    total.count !== null &&
    (minimum > total.count || (allCategoriesKnown && knownCategoryTotal !== total.count))
  ) {
    reason = "contradictory";
  }

  return {
    valid: reason === null,
    reason,
    guestCount: total.count ?? (allCategoriesKnown ? knownCategoryTotal : null),
    adultsCount: adults.count,
    childrenCount: children.count,
    infantsCount: infants.count,
    babyPresence: resolvedBabyPresence,
  };
}

// Une correction de la répartition invalide la déduction précédente, jamais une saisie explicite.
export function refreshInferredAdults(input: GuestCountInput & { adultsStatus: ParsedValueStatus }) {
  if (input.adultsStatus !== "inferred") return;
  const result = validateGuestCounts({ ...input, adults: "" });
  if (result.valid && result.guestCount !== null && result.childrenCount !== null && result.infantsCount !== null) {
    input.adults = String(result.guestCount - result.childrenCount - result.infantsCount);
  } else {
    input.adults = "";
    input.adultsStatus = "missing";
  }
}

export function getParsedStayFormValues(stay: ParsedStay) {
  const datesValid = validateStayDateRange(stay.arrivalDate, stay.departureDate).valid;
  return {
    guestCount: isConfirmed(stay.guestCountStatus) ? stay.guestCount : "",
    guestCountStatus: stay.guestCountStatus,
    adults: isConfirmed(stay.adultsStatus) ? stay.adults : "",
    adultsStatus: stay.adultsStatus,
    children: isConfirmed(stay.childrenStatus) ? stay.children : "",
    childrenStatus: stay.childrenStatus,
    infants: isConfirmed(stay.infantsStatus) ? stay.infants : "",
    infantsStatus: stay.infantsStatus,
    hasBaby: stay.hasBabyStatus === "explicit" ? stay.hasBaby : "",
    hasBabyStatus: stay.hasBabyStatus,
    guestCountsIssue: stay.guestCountsIssue,
    arrivalDate: datesValid && isConfirmed(stay.arrivalDateStatus) ? stay.arrivalDate : "",
    departureDate: datesValid && isConfirmed(stay.departureDateStatus) ? stay.departureDate : "",
  };
}

export function isParsedStayReady(stay: ParsedStay) {
  const datesValid = validateStayDateRange(stay.arrivalDate, stay.departureDate).valid;
  const guestCounts = validateGuestCounts({
    guestCount: stay.guestCount,
    adults: stay.adults,
    children: stay.children,
    infants: stay.infants,
    hasBaby: stay.hasBaby,
  });
  return Boolean(
    stay.firstName.trim() &&
      datesValid &&
      isConfirmed(stay.arrivalDateStatus) &&
      isConfirmed(stay.departureDateStatus) &&
      stay.guestCountStatus !== "invalid" &&
      stay.adultsStatus !== "invalid" &&
      stay.childrenStatus !== "invalid" &&
      stay.infantsStatus !== "invalid" &&
      stay.hasBabyStatus !== "invalid" &&
      stay.guestCountsIssue === null &&
      guestCounts.valid,
  );
}

export function parseOptionalGuestCount(value: string) {
  if (!value.trim()) return null;
  if (!isValidOptionalGuestCount(value)) {
    throw new Error("Le nombre de voyageurs doit être un entier positif ou nul.");
  }
  return Number(value);
}

export function getGuestCountPayload(input: GuestCountInput) {
  const validation = validateGuestCounts(input);
  if (!validation.valid) {
    throw new Error(
      validation.reason === "contradictory"
        ? "Les quantités de voyageurs sont contradictoires."
        : "Les quantités de voyageurs doivent être des entiers positifs ou nuls.",
    );
  }
  return {
    guestCount: validation.guestCount,
    adultsCount: validation.adultsCount,
    childrenCount: validation.childrenCount,
    infantsCount: validation.infantsCount,
    babyPresence: validation.babyPresence,
  };
}

export function parsePlanningText(value: string, suggestedYear = new Date().getFullYear()): ParsedStay[] {
  return splitPlanningIntoStayBlocks(value)
    .map((block, index) => {
      const lines = block.split("\n").map((line) => line.trim()).filter(Boolean);
      const nameLine = lines[0] ?? `Voyageur ${index + 1}`;
      const { firstName, lastName, note } = splitGuestName(nameLine);
      const phone = block.match(/(?:\+?\d[\d\s().-]{7,}\d)/)?.[0]?.trim() ?? "";
      const email = block.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0] ?? "";
      const dates = parseDateRange(block, suggestedYear);
      const counts = parseGuestCounts(block);
      const issueFlag = /defaill|défaill|incident|urgent/i.test(block) ? "watch" : "none";

      return {
        id: `${index}-${nameLine}`,
        raw: block,
        firstName,
        lastName,
        phone,
        email,
        ...counts,
        ...dates,
        issueFlag,
        note,
      };
    });
}
