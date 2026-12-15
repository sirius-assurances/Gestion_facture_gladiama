import { readFile } from "node:fs/promises";
import path from "node:path";
import { INVOICE_IMAGE_FILES, type InvoiceImages } from "@/lib/pdf/generator";
import { renderFacturePointage, type FacturePointagePdfData } from "@/lib/pdf/pointage-generator";

const IMAGE_DIR = path.join(process.cwd(), "public", "images");

async function readImage(file: string): Promise<string | null> {
  try {
    const bytes = await readFile(path.join(IMAGE_DIR, file));
    return `data:image/png;base64,${bytes.toString("base64")}`;
  } catch {
    return null;
  }
}

let cachedImages: Promise<InvoiceImages> | null = null;

function loadImages(): Promise<InvoiceImages> {
  cachedImages ??= Promise.all([
    readImage(INVOICE_IMAGE_FILES.header),
    readImage(INVOICE_IMAGE_FILES.stamp),
    readImage(INVOICE_IMAGE_FILES.footer),
  ]).then(([header, stamp, footer]) => ({ header, stamp, footer }));
  return cachedImages;
}

export async function generateFacturePointagePdfBuffer(data: FacturePointagePdfData): Promise<Buffer> {
  const doc = renderFacturePointage(data, await loadImages());
  return Buffer.from(doc.output("arraybuffer"));
}
