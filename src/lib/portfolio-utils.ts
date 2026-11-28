export const INDIVIDUAL_NOTE_MARKER = "\n\nObservação individual:\n";

/**
 * Combines the collective experience narrative with an optional individual student note
 * so that individual remarks add to—rather than overwrite—the collective narrative.
 */
export function combinePortfolioDescription(collective: string, individual: string): string {
    const c = (collective || "").trim();
    const i = (individual || "").trim();

    if (c && i) {
        if (i === c || i.startsWith(c)) {
            return i;
        }
        return `${c}${INDIVIDUAL_NOTE_MARKER}${i}`;
    }

    return c || i;
}

/**
 * Splits a persisted PortfolioEntry description into collective and individual parts
 * when formatted with INDIVIDUAL_NOTE_MARKER, preserving backwards compatibility.
 */
export function parsePortfolioDescription(description?: string | null): {
    collective: string;
    individual: string | null;
} {
    const raw = (description || "").trim();
    if (!raw) {
        return { collective: "", individual: null };
    }

    const idx = raw.indexOf(INDIVIDUAL_NOTE_MARKER);
    if (idx !== -1) {
        const collective = raw.slice(0, idx).trim();
        const individual = raw.slice(idx + INDIVIDUAL_NOTE_MARKER.length).trim();
        return {
            collective,
            individual: individual || null,
        };
    }

    return { collective: raw, individual: null };
}

