import type { AssistantResponsePayload, PublicCampusPayload, RoutingMode } from '../src/types/campus';

const ALLOWED_MODES = new Set<RoutingMode>(['wheelchair', 'standard', 'visual', 'shaded']);

export async function askCampusAssistant(
  question: string,
  campus: PublicCampusPayload,
): Promise<AssistantResponsePayload> {
  const apiKey = (process.env.GEMINI_API_KEY ?? '').trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    const err = new Error(
      'AI assistant requires a Gemini API key configured in Settings > Secrets. Use the Route planner and Search tabs to explore AIOU Sector H-8 right away.',
    ) as Error & { statusCode?: number };
    err.statusCode = 503;
    throw err;
  }

  const { GoogleGenAI, ThinkingLevel, Type } = await import('@google/genai');

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  // Ground exclusively on non-sensitive public data for the active institution.
  const campusContext = {
    institution: {
      id: campus.institution.id,
      name: campus.institution.name,
      location: `${campus.institution.location}, ${campus.institution.city}, ${campus.institution.country}`,
      emergencyPhone: campus.institution.emergencyPhone,
      facilitationPhone: campus.institution.facilitationPhone,
    },
    buildings: campus.buildings.map((b) => ({
      id: b.id,
      code: b.code,
      name: b.name,
      category: b.category,
      hours: b.hours,
      contactExt: b.contactExt,
      departments: b.departments,
      services: b.services,
      accessibility: b.accessibility,
    })),
    transport: campus.transport.map((t) => ({
      code: t.code,
      name: t.name,
      boardingLabel: t.boardingLabel,
      boardingBuildingId: t.boardingBuildingId,
      frequency: t.frequency,
      hours: t.hours,
      wheelchairLift: t.wheelchairLift,
      accessibilityNote: t.accessibilityNote,
      status: t.status,
      stops: t.stops,
    })),
    activeAccessibilityNotices: campus.reports
      .filter((r) => r.status === 'open' || r.status === 'in_progress')
      .map((r) => ({
        locationLabel: r.locationLabel,
        category: r.category,
        severity: r.severity,
        description: r.description,
      })),
  };

  const systemInstruction = `You are AccessMate's helpful, accessible campus navigation guide exclusively for ${campus.institution.name} (${campus.institution.location}, ${campus.institution.city}).
Answer clearly, concisely (2 to 4 plain sentences), and kindly in plain text (no markdown headers or code fences).
Only reference verified buildings, departments, gates, hours, accessibility notes, and shuttles provided in the campus context JSON below. Never fabricate another university's data or unknown offices.
When describing directions for mobility, wheelchair, visual, or shaded needs, mention concrete ramps, lifts, tactile paving, Braille support, or active notices from the data.
Return valid JSON matching the requested schema. Include at most 3 valid building IDs in recommendedBuildingIds.`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Campus data JSON:\n${JSON.stringify(campusContext)}\n\nUser question: ${question}`,
    config: {
      systemInstruction,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          answer: {
            type: Type.STRING,
            description: 'Clear 2-4 sentence plain-language answer grounded in the AIOU campus data.',
          },
          recommendedBuildingIds: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'Up to 3 matching building ids from campusContext.buildings.',
          },
          suggestedMode: {
            type: Type.STRING,
            description: 'One of wheelchair, standard, visual, shaded, or empty string if unspecified.',
          },
          suggestedOriginId: {
            type: Type.STRING,
            description: 'Optional starting gate or building id if the user mentioned starting from one, else empty string.',
          },
        },
        required: ['answer', 'recommendedBuildingIds'],
      },
    },
  });

  const validBuildingIds = new Set(campus.buildings.map((b) => b.id));
  const rawText = (response.text ?? '').trim();
  const parsed = JSON.parse(rawText) as {
    answer?: string;
    recommendedBuildingIds?: string[];
    suggestedMode?: string;
    suggestedOriginId?: string;
  };

  const modeCandidate = (parsed.suggestedMode ?? '').trim() as RoutingMode;
  const originCandidate = (parsed.suggestedOriginId ?? '').trim();

  return {
    answer: (parsed.answer ?? 'I could not formulate an answer from the current campus directory.').trim(),
    recommendedBuildingIds: Array.isArray(parsed.recommendedBuildingIds)
      ? parsed.recommendedBuildingIds.filter((id) => validBuildingIds.has(id)).slice(0, 3)
      : [],
    suggestedMode: ALLOWED_MODES.has(modeCandidate) ? modeCandidate : null,
    suggestedOriginId: validBuildingIds.has(originCandidate) ? originCandidate : null,
  };
}
