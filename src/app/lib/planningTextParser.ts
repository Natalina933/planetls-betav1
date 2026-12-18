export type ParsedValueStatus = "explicit" | "inferred" | "missing" | "proposed" | "invalid";

export type ParsedStay = {
  id: string;
  raw: string;
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  adults: string;
  adultsStatus: ParsedValueStatus;
  children: string;
  childrenStatus: ParsedValueStatus;
  hasBaby: string;
  hasBabyStatus: ParsedValueStatus;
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

function toIsoDate(day: string, month: string | undefined, year: number) {
  if (!month) return null;
  const normalizedMonth = month.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");
  const monthNumber = monthNumbers[normalizedMonth] ?? monthNumbers[month.toLowerCase()];
  const numericDay = Number(day);
  if (!monthNumber || numericDay < 1 || numericDay > 31 || !Number.isInteger(year) || year < 1) return null;
  return `${year}-${String(monthNumber).padStart(2, "0")}-${String(numericDay).padStart(2, "0")}`;
}

function sameMonth(left: string, right: string) {
  const normalize = (value: string) => value.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");
  return normalize(left) === normalize(right);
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
    const monthsMatch = sameMonth(startMonth, endMonthRaw);
    const explicitStartYear = startYearRaw ? Number(startYearRaw) : undefined;
    const explicitEndYear = endYearRaw ? Number(endYearRaw) : undefined;
    const inferredStartYear = explicitStartYear === undefined && explicitEndYear !== undefined && monthsMatch
      ? explicitEndYear
      : undefined;
    const inferredEndYear = explicitEndYear === undefined && explicitStartYear !== undefined && monthsMatch
      ? explicitStartYear
      : undefined;
    const arrivalYear = explicitStartYear ?? inferredStartYear ?? suggestedYear;
    const departureYear = explicitEndYear ?? inferredEndYear ?? suggestedYear;
    const arrivalYearStatus: ParsedValueStatus =
      explicitStartYear !== undefined ? "explicit" : inferredStartYear !== undefined ? "inferred" : "proposed";
    const departureYearStatus: ParsedValueStatus =
      explicitEndYear !== undefined ? "explicit" : inferredEndYear !== undefined ? "inferred" : "proposed";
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

  return {
    arrivalDate: "",
    arrivalDateStatus: "missing" as const,
    departureDate: "",
    departureDateStatus: "missing" as const,
  };
}

function parseGuestCounts(
  block: string,
): Pick<ParsedStay, "adults" | "adultsStatus" | "children" | "childrenStatus" | "hasBaby" | "hasBabyStatus"> {
  const adultsMatch = block.match(/(\d+)\s*adult/i);
  const childrenMatch = block.match(/(\d+)\s*enfant/i);
  const adultMentioned = /adult/i.test(block);
  const childrenMentioned = /enfant/i.test(block);
  const babyMatch = block.match(/(?:(\d+)\s*)?b[ée]b[ée]/i);
  const babyAbsence = /(?:\b(?:sans|aucun(?:e)?|pas\s+de)\s+b[ée]b[ée]|\b0\s*b[ée]b[ée])/i.test(block);
  const totalMatch = block.match(/(\d+)\s*(?:personnes?|voyageurs?)/i);

  const numericAdults = adultsMatch ? Number(adultsMatch[1]) : null;
  const numericChildren = childrenMatch ? Number(childrenMatch[1]) : null;
  let adults = numericAdults !== null && Number.isSafeInteger(numericAdults) ? String(numericAdults) : "";
  let adultsStatus: ParsedValueStatus = adultsMatch
    ? Number.isSafeInteger(numericAdults)
      ? "explicit"
      : "invalid"
    : adultMentioned
      ? "invalid"
      : "missing";
  const children = numericChildren !== null && Number.isSafeInteger(numericChildren) ? String(numericChildren) : "";
  const childrenStatus: ParsedValueStatus = childrenMatch
    ? Number.isSafeInteger(numericChildren)
      ? "explicit"
      : "invalid"
    : childrenMentioned
      ? "invalid"
      : "missing";
  let hasBaby = "";
  let hasBabyStatus: ParsedValueStatus = "missing";

  if (babyAbsence) {
    hasBaby = "no";
    hasBabyStatus = "explicit";
  } else if (babyMatch) {
    const babyCount = babyMatch[1] === undefined ? 1 : Number(babyMatch[1]);
    hasBaby = babyCount === 0 ? "no" : "yes";
    hasBabyStatus = "explicit";
  }

  if (
    adultsStatus === "missing" &&
    totalMatch &&
    childrenStatus === "explicit" &&
    hasBabyStatus === "explicit" &&
    hasBaby === "no"
  ) {
    const inferredAdults = Number(totalMatch[1]) - Number(children);
    if (Number.isSafeInteger(inferredAdults) && inferredAdults >= 0) {
      adults = String(inferredAdults);
      adultsStatus = "inferred";
    } else {
      adultsStatus = "invalid";
    }
  }

  return { adults, adultsStatus, children, childrenStatus, hasBaby, hasBabyStatus };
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
  if (!value.trim()) return true;
  const count = Number(value);
  return Number.isSafeInteger(count) && count >= 0;
}

export function getParsedStayFormValues(stay: ParsedStay) {
  return {
    adults: isConfirmed(stay.adultsStatus) ? stay.adults : "",
    children: isConfirmed(stay.childrenStatus) ? stay.children : "",
    hasBaby: stay.hasBabyStatus === "explicit" ? stay.hasBaby : "",
    arrivalDate: isConfirmed(stay.arrivalDateStatus) ? stay.arrivalDate : "",
    departureDate: isConfirmed(stay.departureDateStatus) ? stay.departureDate : "",
  };
}

export function isParsedStayReady(stay: ParsedStay) {
  return Boolean(
    stay.firstName.trim() &&
      stay.arrivalDate &&
      isConfirmed(stay.arrivalDateStatus) &&
      stay.departureDate &&
      isConfirmed(stay.departureDateStatus) &&
      stay.adultsStatus !== "invalid" &&
      stay.childrenStatus !== "invalid" &&
      stay.hasBabyStatus !== "invalid" &&
      isValidOptionalGuestCount(stay.adults) &&
      isValidOptionalGuestCount(stay.children),
  );
}

export function parseOptionalGuestCount(value: string) {
  if (!value.trim()) return null;
  if (!isValidOptionalGuestCount(value)) {
    throw new Error("Le nombre de voyageurs doit être un entier positif ou nul.");
  }
  return Number(value);
}

export function getGuestCountPayload(adults: string, children: string, hasBaby: string) {
  const adultsCount = parseOptionalGuestCount(adults);
  const childrenCount = parseOptionalGuestCount(children);
  const babyPresence =
    hasBaby === "" ? null : hasBaby === "yes" ? true : hasBaby === "no" ? false : undefined;
  if (babyPresence === undefined) {
    throw new Error("Choisissez Oui, Non ou Non renseigné pour la présence d’un bébé.");
  }
  const infantsCount = babyPresence === null ? null : babyPresence ? 1 : 0;
  const guestCount =
    adultsCount !== null && childrenCount !== null && infantsCount !== null
      ? adultsCount + childrenCount + infantsCount
      : null;

  return { adultsCount, childrenCount, babyPresence, infantsCount, guestCount };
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
