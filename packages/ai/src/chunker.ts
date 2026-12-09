import type { ChapterChunkMetadata } from '@tool-school/shared';
import { PDFParse } from 'pdf-parse';
import { AI_TUNING } from './config';

export interface TextChunk {
  chunkIndex: number;
  content: string;
  metadata: ChapterChunkMetadata;
}

export interface ChunkingOptions {
  targetChars?: number;
  overlapChars?: number;
}

interface ExtractedPdfPage {
  pageNumber: number;
  text: string;
}

interface MarkdownSection {
  heading: string | null;
  body: string;
}

const DEFAULT_TARGET_CHARS = AI_TUNING.chunkTargetChars;
const DEFAULT_OVERLAP_CHARS = AI_TUNING.chunkOverlapChars;

function normalizeWhitespace(input: string): string {
  return input
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function splitMarkdownIntoSections(markdown: string): MarkdownSection[] {
  const normalized = normalizeWhitespace(markdown);
  if (!normalized) {
    return [];
  }

  const lines = normalized.split('\n');
  const sections: MarkdownSection[] = [];
  let currentHeading: string | null = null;
  let currentLines: string[] = [];

  for (const line of lines) {
    const headingMatch = /^(#{1,3})\s+(.+)$/.exec(line.trim());
    if (headingMatch && headingMatch[2]) {
      const accumulated = currentLines.join('\n').trim();
      if (accumulated.length > 0) {
        sections.push({
          heading: currentHeading,
          body: accumulated
        });
      }
      currentHeading = headingMatch[2].trim();
      currentLines = [line];
    } else {
      currentLines.push(line);
    }
  }

  const trailing = currentLines.join('\n').trim();
  if (trailing.length > 0) {
    sections.push({
      heading: currentHeading,
      body: trailing
    });
  }

  return sections;
}

function splitTextWithOverlap(
  text: string,
  targetChars: number,
  overlapChars: number
): string[] {
  const cleaned = normalizeWhitespace(text);
  if (cleaned.length === 0) {
    return [];
  }
  if (cleaned.length <= targetChars) {
    return [cleaned];
  }

  const chunks: string[] = [];
  let start = 0;

  while (start < cleaned.length) {
    let end = Math.min(start + targetChars, cleaned.length);

    if (end < cleaned.length) {
      const paragraphBreak = cleaned.lastIndexOf('\n\n', end);
      const sentenceBreak = cleaned.lastIndexOf('. ', end);
      const minAcceptableBreak = start + Math.floor(targetChars * 0.55);

      if (paragraphBreak >= minAcceptableBreak) {
        end = paragraphBreak + 2;
      } else if (sentenceBreak >= minAcceptableBreak) {
        end = sentenceBreak + 2;
      }
    }

    const slice = cleaned.slice(start, end).trim();
    if (slice.length > 0) {
      chunks.push(slice);
    }

    if (end >= cleaned.length) {
      break;
    }

    const nextStart = Math.max(end - overlapChars, start + 1);
    start = nextStart;
  }

  return chunks;
}

export async function extractPdfPages(pdfBuffer: Buffer): Promise<ExtractedPdfPage[]> {
  const parser = new PDFParse({ data: pdfBuffer });

  try {
    const result = await parser.getText();
    if ('pages' in result && Array.isArray(result.pages) && result.pages.length > 0) {
      const pages: ExtractedPdfPage[] = [];
      for (const [idx, pageObj] of result.pages.entries()) {
        if (
          typeof pageObj === 'object' &&
          pageObj !== null &&
          'text' in pageObj &&
          typeof pageObj.text === 'string'
        ) {
          const pageNum =
            'num' in pageObj && typeof pageObj.num === 'number'
              ? pageObj.num
              : idx + 1;
          const cleaned = normalizeWhitespace(pageObj.text);
          if (cleaned.length > 0) {
            pages.push({ pageNumber: pageNum, text: cleaned });
          }
        }
      }
      if (pages.length > 0) {
        return pages;
      }
    }

    const rawText = typeof result.text === 'string' ? result.text : '';
    const splitByFormFeed = rawText
      .split('\f')
      .map((segment) => normalizeWhitespace(segment))
      .filter((segment) => segment.length > 0);

    return splitByFormFeed.map((text, index) => ({
      pageNumber: index + 1,
      text
    }));
  } finally {
    await parser.destroy();
  }
}

export function chunkChapterContent(params: {
  chapterTitle: string;
  markdown: string;
  pdfPages?: ExtractedPdfPage[];
  options?: ChunkingOptions;
}): TextChunk[] {
  const targetChars = params.options?.targetChars ?? DEFAULT_TARGET_CHARS;
  const overlapChars = params.options?.overlapChars ?? DEFAULT_OVERLAP_CHARS;
  const output: TextChunk[] = [];

  const mdSections = splitMarkdownIntoSections(params.markdown);
  for (const section of mdSections) {
    const slices = splitTextWithOverlap(section.body, targetChars, overlapChars);
    for (const slice of slices) {
      output.push({
        chunkIndex: output.length,
        content: slice,
        metadata: {
          chapterTitle: params.chapterTitle,
          heading: section.heading,
          page: null
        }
      });
    }
  }

  for (const pdfPage of params.pdfPages ?? []) {
    const slices = splitTextWithOverlap(pdfPage.text, targetChars, overlapChars);
    for (const slice of slices) {
      output.push({
        chunkIndex: output.length,
        content: slice,
        metadata: {
          chapterTitle: params.chapterTitle,
          heading: `PDF Page ${pdfPage.pageNumber}`,
          page: pdfPage.pageNumber
        }
      });
    }
  }

  return output;
}