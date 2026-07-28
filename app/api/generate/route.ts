import { GoogleGenAI } from "@google/genai";
import { NextRequest, NextResponse } from "next/server";
import sharp from "sharp";

const ALLOWED_IMAGE_SIZES = new Set(["512px", "1K", "2K", "4K"]);
const ALLOWED_ASPECT_RATIOS = new Set(["1:1", "3:2", "4:3", "16:9", "9:16"]);
const ALLOWED_IMAGE_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/avif"]);
const ALLOWED_EDIT_MODES = new Set(["showroom", "plate-only"]);
const MAX_BASE64_LENGTH = 28_000_000;

type ParsedImage = { mimeType: string; data: string };

async function normalizeForGemini(image: ParsedImage | null) {
  if (!image || image.mimeType !== "image/avif") return image;
  try {
    const png = await sharp(Buffer.from(image.data, "base64"), {
      limitInputPixels: 40_000_000,
    })
      .rotate()
      .png()
      .toBuffer();
    if (png.length * 4 / 3 > MAX_BASE64_LENGTH) return null;
    return { mimeType: "image/png", data: png.toString("base64") };
  } catch {
    return null;
  }
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error ?? "");
}

export async function POST(req: NextRequest) {
  try {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      return NextResponse.json(
        { error: "De beeldgenerator is nog niet geconfigureerd. Voeg server-side een Gemini API-sleutel toe." },
        { status: 503 }
      );
    }

    const body = await req.json();
    const { 
      carImage,          // Base64 string (with or without data:image/...)
      backgroundImage,   // Base64 string
      plateHolderImage,  // Base64 string
      imageSize = "1K",  // "1K", "2K", "4K", or "512px"
      aspectRatio = "16:9",
      editMode = "showroom",
      customPrompt = ""  // Additional user constraints
    } = body;

    if (
      !ALLOWED_IMAGE_SIZES.has(imageSize) ||
      !ALLOWED_ASPECT_RATIOS.has(aspectRatio) ||
      typeof editMode !== "string" ||
      !ALLOWED_EDIT_MODES.has(editMode)
    ) {
      return NextResponse.json({ error: "Ongeldige afbeeldingsinstellingen." }, { status: 400 });
    }

    if (typeof customPrompt !== "string" || customPrompt.length > 2_000) {
      return NextResponse.json({ error: "De aanvullende instructie is te lang of ongeldig." }, { status: 400 });
    }

    if (!carImage) {
      return NextResponse.json(
        { error: "Kies of upload een foto van de occasion (auto)." },
        { status: 400 }
      );
    }

    if (editMode === "plate-only" && !plateHolderImage) {
      return NextResponse.json(
        { error: "Upload een kentekenplaathouder voor de modus Alleen kentekenplaathouder." },
        { status: 400 }
      );
    }

    // Helper to extract clean base64 data and mimeType
    const parseBase64 = (base64Str: unknown) => {
      if (typeof base64Str !== "string" || !base64Str || base64Str.length > MAX_BASE64_LENGTH) return null;
      const match = base64Str.match(/^data:([^;]+);base64,(.+)$/);
      if (match) {
        if (!ALLOWED_IMAGE_MIME_TYPES.has(match[1].toLowerCase())) return null;
        return { mimeType: match[1], data: match[2] };
      }
      // Fallback if raw base64 string
      return { mimeType: "image/jpeg", data: base64Str };
    };

    const [carPartParsed, bgPartParsed, platePartParsed] = await Promise.all([
      normalizeForGemini(parseBase64(carImage)),
      backgroundImage ? normalizeForGemini(parseBase64(backgroundImage)) : null,
      plateHolderImage ? normalizeForGemini(parseBase64(plateHolderImage)) : null,
    ]);

    if (!carPartParsed) {
      return NextResponse.json(
        { error: "Ongeldig bestandsformaat voor de occasion foto." },
        { status: 400 }
      );
    }

    if ((backgroundImage && !bgPartParsed) || (plateHolderImage && !platePartParsed)) {
      return NextResponse.json(
        { error: "Een achtergrond- of kentekenplaathouderbestand is ongeldig of te groot." },
        { status: 400 }
      );
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "smart-cardealer-studio",
        },
      },
    });

    // We build the parts array.
    // The Gemini 3.1 Flash Image model is excellent at taking input reference images
    // and combining them based on instructions.
    const parts: any[] = [];

    // Part 1: The Occasion Car image (primary input)
    parts.push({
      inlineData: {
        mimeType: carPartParsed.mimeType,
        data: carPartParsed.data
      }
    });

    // Part 2: The background image (if provided)
    if (bgPartParsed) {
      parts.push({
        inlineData: {
          mimeType: bgPartParsed.mimeType,
          data: bgPartParsed.data
        }
      });
    }

    // Part 3: The license plate holder brand text/logo image (if provided)
    if (platePartParsed) {
      parts.push({
        inlineData: {
          mimeType: platePartParsed.mimeType,
          data: platePartParsed.data
        }
      });
    }

    // Construct mode-specific instructions for the image editing model.
    const instructionPrompt = editMode === "plate-only" ? `
You are a professional automotive digital studio editor. Your only task is to replace the visible license plate holder on the provided occasion car image.

Required Tasks:
1. Detect the existing license plate and license plate holder on the vehicle, front or rear according to the supplied camera angle.
2. Replace only that plate/holder area with the supplied replacement graphic. Preserve the supplied brand name and logo exactly, without inventing another dealer name.
3. Align the replacement naturally with the bumper perspective, scale, lighting and local shadows.

Absolute preservation rules:
- Keep the original photo background exactly as it appears. Do not replace, regenerate, clean up, blur or alter the buildings, pavement, trees, sky, people, other vehicles or any other background element.
- Do not crop, reframe, rotate or change the aspect ratio of the original photo.
- Keep the vehicle body, paint, reflections, glass, wheels, shadows, camera angle and all details unchanged. Do not add or remove objects.
- Make no changes outside the immediate license plate and plate holder area.

${customPrompt ? `Additional User Request: ${customPrompt}` : ""}

Return the same occasion photo with only the license plate holder replaced. The result must look realistic and ready for a vehicle listing.
` : `
You are a professional automotive digital studio editor. Your job is to edit the provided occasion car image with absolute precision and realism.

Required Tasks:
1. Remove the entire background of the original car image (the buildings, pavement, outdoor elements, trees, and other clutter).
2. Place the car seamlessly into the provided luxury showroom background. Ensure the shadows beneath the car tires are perfectly soft, realistic, and match the showroom white floor's gloss and reflection. The placement must look 100% natural and high-end.
3. Detect the license plate and license plate holder on the car (either front or rear, depending on the car perspective). When a replacement graphic is provided, completely cover and replace the existing plate/holder with that exact graphic. Preserve its supplied brand name and logo without inventing another dealer name. The graphic should look flat and perfectly aligned with the car bumper, maintaining correct perspective, lighting, and shadow.
4. Keep the vehicle's body color, paint reflections, glass transparency, wheels, and all intricate details completely untouched and authentic.
5. Do not modify the original car shape or add any other objects.

${customPrompt ? `Additional User Request: ${customPrompt}` : ""}

Ensure the final result looks highly polished, clean, premium, and ready for a digital automotive showroom listing.
`;

    parts.push({ text: instructionPrompt });

    // Call the high-quality image generation/editing model
    // resolution options: "512px", "1K", "2K", "4K"
    const response = await ai.models.generateContent({
      model: 'gemini-3.1-flash-image',
      contents: {
        parts: parts,
      },
      config: {
        imageConfig: {
          aspectRatio: aspectRatio,
          imageSize: imageSize as any // Supports "1K", "2K", "4K", or "512px"
        }
      }
    });

    let generatedBase64 = "";
    let responseText = "";

    if (response.candidates && response.candidates[0]?.content?.parts) {
      for (const part of response.candidates[0].content.parts) {
        if (part.inlineData?.data) {
          generatedBase64 = part.inlineData.data;
        } else if (part.text) {
          responseText += part.text + " ";
        }
      }
    }

    if (!generatedBase64) {
      // If we couldn't find a direct inline image data response, we look for a text error
      return NextResponse.json({
        error: "Het model kon de bewerkte afbeelding niet genereren. Controleer uw invoerafbeeldingen.",
        details: responseText || "No image part returned in response candidates."
      }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      image: `data:image/png;base64,${generatedBase64}`,
      message: editMode === "plate-only"
        ? "Kentekenplaathouder succesvol toegepast met behoud van de originele achtergrond."
        : "Afbeelding succesvol gegenereerd!"
    });

  } catch (error: unknown) {
    console.error("Error generating showroom image:", error);
    
    const errorString = errorMessage(error);
    if (errorString.includes("RESOURCE_EXHAUSTED") || errorString.includes("spending cap") || errorString.includes("429")) {
      return NextResponse.json({
        error: "Uw Google AI Studio project heeft het maandelijkse budgetlimiet (spending cap) of de quota bereikt.",
        details: "Om dit op te lossen, verhoog uw budgetlimiet (spending cap) via https://ai.studio/spend of controleer uw billing instellingen in Google AI Studio."
      }, { status: 429 });
    }

    return NextResponse.json({
      error: "Er is een fout opgetreden bij het verwerken van uw verzoek via de Gemini API.",
      details: "Controleer de serverconfiguratie en probeer het opnieuw."
    }, { status: 500 });
  }
}
