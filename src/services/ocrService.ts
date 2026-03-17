import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "" });

export async function performOCR(base64Image: string): Promise<string> {
  try {
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: [
        {
          parts: [
            { text: "Extract all text from this image. Return only the text found, maintaining basic layout if possible. If no text is found, say 'No text detected'." },
            {
              inlineData: {
                mimeType: "image/png",
                data: base64Image.split(",")[1],
              },
            },
          ],
        },
      ],
    });

    return response.text || "No text detected";
  } catch (error) {
    console.error("OCR Error:", error);
    return "Error performing OCR. Please check your API key.";
  }
}
